import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clock, X } from 'lucide-react';
import { HeroBanner } from '../../components/HeroBanner';
import { PromptBuilder } from '../../components/PromptBuilder';
import { PromptInspector } from '../../components/PromptInspector';
import { PromptLibrary } from '../../components/PromptLibrary';
import { useAuth } from '../../contexts/AuthContext';
import {
  COOLDOWN_SECONDS,
  useStudioSession,
} from '../../contexts/StudioSessionContext';
import { STARTER_PROMPTS } from '../../data/starterPrompts';
import {
  analyzePromptApi,
  generateSampleInputApi,
  hasCachedAiAction,
  runPromptSuiteApi,
  sendChatMessageApi,
  suggestPromptApi,
  testPromptApi,
} from '../../services/promptApi';
import type {
  ChatMessage,
  InspectorTab,
  MobileSection,
  PromptAnalysis,
  PromptChangeItem,
  PromptFields,
  PromptVariable,
  SavedPrompt,
  SmartSuggestion,
  TestRunResult,
} from '../../types/prompt';
import {
  evaluatePromptLocally,
  getLocalSuggestions,
} from '../../utils/localPromptEngine';
import { extractTemplateVariables } from '../../utils/promptHelpers';
import {
  clearScopedPromptChat,
  getIdentityScope,
  loadScopedPromptChat,
  loadScopedPromptLibrary,
  PENDING_IDENTITY_SCOPE,
  purgeLegacyPromptChatStorage,
  saveScopedPromptChat,
  saveScopedPromptLibrary,
} from '../../utils/scopedPersistence';

const EMPTY_FIELDS: PromptFields = {
  audience: '',
  tone: '',
  context: '',
  task: '',
  outputFormat: '',
};

interface PromptLabScopedState {
  ownerScope: string;
  library: SavedPrompt[];
  chatMessages: ChatMessage[];
}

function buildVarValuesMap(vars?: PromptVariable[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const v of vars ?? []) {
    map[v.name] = v.exampleValue;
  }
  return map;
}

export interface PromptLabControllerProps {
  activeNav: 'builder' | InspectorTab;
  inspectorTab: InspectorTab;
  mobileSection: MobileSection;
  onNavigate: (target: 'builder' | InspectorTab) => void;
  onMobileSectionChange: (section: MobileSection) => void;
  onInspectorTabChange: (tab: InspectorTab) => void;
  registerSaveHandler: (handler: () => void, hasActiveId: boolean, isSavedFeedback: boolean) => void;
}

export const PromptLabStudio: React.FC<PromptLabControllerProps> = ({
  activeNav,
  inspectorTab,
  mobileSection,
  onNavigate,
  onMobileSectionChange,
  onInspectorTabChange,
  registerSaveHandler,
}) => {
  const { user, authReady } = useAuth();
  const {
    cooldownSeconds,
    startCooldown,
    buildPacingText,
    updateUsageSnapshot,
    notice,
    setNotice,
    notifyCopied,
    requireSignInForAi,
    handleAiError,
  } = useStudioSession();

  const targetScope = authReady ? getIdentityScope(user?.uid) : null;

  const [scopedState, setScopedState] = useState<PromptLabScopedState>(() => {
    if (targetScope) {
      purgeLegacyPromptChatStorage();
      return {
        ownerScope: targetScope,
        library: loadScopedPromptLibrary(targetScope, STARTER_PROMPTS),
        chatMessages: loadScopedPromptChat(targetScope),
      };
    }
    return {
      ownerScope: PENDING_IDENTITY_SCOPE,
      library: STARTER_PROMPTS,
      chatMessages: [],
    };
  });

  const library = scopedState.library;
  const chatMessages = scopedState.chatMessages;
  const initialPrompt = library[0] ?? null;

  const [activePromptId, setActivePromptId] = useState<string | null>(
    initialPrompt?.id ?? null
  );
  const [title, setTitle] = useState<string>(initialPrompt?.title ?? 'Untitled Prompt');
  const [category, setCategory] = useState<string>(
    initialPrompt?.category ?? 'General'
  );
  const [fields, setFields] = useState<PromptFields>(
    initialPrompt?.fields ?? EMPTY_FIELDS
  );
  const [promptText, setPromptText] = useState<string>(
    initialPrompt?.promptText ?? ''
  );
  const [variablesMeta, setVariablesMeta] = useState<PromptVariable[]>(
    initialPrompt?.variables ?? []
  );
  const [variableValues, setVariableValues] = useState<Record<string, string>>(() =>
    buildVarValuesMap(initialPrompt?.variables)
  );
  const [sampleInput, setSampleInput] = useState<string>('');

  // Account-isolated AI states
  const [rationale, setRationale] = useState<string | null>(null);
  const [previousPromptText, setPreviousPromptText] = useState<string | null>(null);
  const [changesSummary, setChangesSummary] = useState<PromptChangeItem[]>([]);
  const [analysis, setAnalysis] = useState<PromptAnalysis | null>(null);
  const [suggestions, setSuggestions] = useState<SmartSuggestion[]>([]);
  const [suggestionSnapshots, setSuggestionSnapshots] = useState<
    Record<string, { promptText: string; fields: PromptFields }>
  >({});
  const [testResult, setTestResult] = useState<TestRunResult | null>(null);
  const [previousTestResult, setPreviousTestResult] =
    useState<TestRunResult | null>(null);

  // Cache indicators
  const [lastResultFromCache, setLastResultFromCache] = useState(false);
  const [analysisFromCache, setAnalysisFromCache] = useState(false);
  const [suggestionsFromCache, setSuggestionsFromCache] = useState(false);
  const [testFromCache, setTestFromCache] = useState(false);

  // Loading states
  const [isGenerating, setIsGenerating] = useState(false);
  const [isImproving, setIsImproving] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [isGeneratingSamples, setIsGeneratingSamples] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isChatting, setIsChatting] = useState(false);
  const [isSavedFeedback, setIsSavedFeedback] = useState(false);

  const activeScopeRef = useRef<string | null>(targetScope);
  activeScopeRef.current = targetScope;
  const lastLoadedScopeRef = useRef<string | null>(targetScope);
  const hasUserEditedRef = useRef(false);

  const setLibrary = (
    next: SavedPrompt[] | ((prev: SavedPrompt[]) => SavedPrompt[]),
    expectedScope?: string | null
  ) => {
    const scopeToCheck = expectedScope ?? activeScopeRef.current;
    if (!scopeToCheck) return;
    setScopedState((prev) => {
      if (prev.ownerScope !== scopeToCheck) return prev;
      const updated = typeof next === 'function' ? next(prev.library) : next;
      return { ...prev, library: updated };
    });
  };

  const setChatMessages = (
    next: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[]),
    expectedScope?: string | null
  ) => {
    const scopeToCheck = expectedScope ?? activeScopeRef.current;
    if (!scopeToCheck) return;
    setScopedState((prev) => {
      if (prev.ownerScope !== scopeToCheck) return prev;
      const updated = typeof next === 'function' ? next(prev.chatMessages) : next;
      return { ...prev, chatMessages: updated };
    });
  };

  const syncBuilderToPrompt = (item: SavedPrompt | null) => {
    setActivePromptId(item?.id ?? null);
    setTitle(item?.title ?? 'Untitled Prompt');
    setCategory(item?.category ?? 'General');
    setFields(item ? { ...item.fields } : { ...EMPTY_FIELDS });
    setPromptText(item?.promptText ?? '');
    setVariablesMeta(item?.variables ?? []);
    setVariableValues(buildVarValuesMap(item?.variables));
    setSampleInput('');
  };

  // Load new identity's library & chat strictly BEFORE persistence is allowed
  useEffect(() => {
    purgeLegacyPromptChatStorage();
    if (!targetScope) return;

    const isAccountTransition =
      lastLoadedScopeRef.current !== null &&
      lastLoadedScopeRef.current !== targetScope;
    const isInitialResolutionFromPending =
      lastLoadedScopeRef.current === null &&
      scopedState.ownerScope === PENDING_IDENTITY_SCOPE;

    if (scopedState.ownerScope !== targetScope) {
      const nextLibrary = loadScopedPromptLibrary(targetScope, STARTER_PROMPTS);
      const nextChat = loadScopedPromptChat(targetScope);
      setScopedState({
        ownerScope: targetScope,
        library: nextLibrary,
        chatMessages: nextChat,
      });

      if (
        isAccountTransition ||
        (isInitialResolutionFromPending && !hasUserEditedRef.current)
      ) {
        syncBuilderToPrompt(nextLibrary[0] ?? null);
        hasUserEditedRef.current = false;
      }

      if (isAccountTransition) {
        setRationale(null);
        setPreviousPromptText(null);
        setChangesSummary([]);
        setAnalysis(null);
        setSuggestions([]);
        setSuggestionSnapshots({});
        setTestResult(null);
        setPreviousTestResult(null);
        setLastResultFromCache(false);
        setAnalysisFromCache(false);
        setSuggestionsFromCache(false);
        setTestFromCache(false);
        setNotice(null);
      }
    }

    lastLoadedScopeRef.current = targetScope;
  }, [targetScope, scopedState.ownerScope, setNotice]);

  // Persist Prompt Library ONLY when scopedState.ownerScope matches targetScope
  useEffect(() => {
    if (!targetScope) return;
    if (scopedState.ownerScope !== targetScope) return;
    saveScopedPromptLibrary(targetScope, scopedState.library);
  }, [scopedState.library, scopedState.ownerScope, targetScope]);

  // Persist Prompt Chat ONLY for authenticated users and matching ownerScope
  useEffect(() => {
    if (!targetScope || targetScope === 'guest') return;
    if (scopedState.ownerScope !== targetScope) return;
    saveScopedPromptChat(targetScope, scopedState.chatMessages);
  }, [scopedState.chatMessages, scopedState.ownerScope, targetScope]);

  const hasAnyFields = useMemo(
    () =>
      Boolean(
        fields.audience.trim() ||
          fields.tone.trim() ||
          fields.context.trim() ||
          fields.task.trim() ||
          fields.outputFormat.trim()
      ),
    [fields]
  );

  const handleFieldChange = (field: keyof PromptFields, value: string) => {
    hasUserEditedRef.current = true;
    setFields((prev) => ({ ...prev, [field]: value }));
  };

  const resetTransientResults = () => {
    setRationale(null);
    setPreviousPromptText(null);
    setChangesSummary([]);
    setAnalysis(null);
    setSuggestions([]);
    setSuggestionSnapshots({});
    setTestResult(null);
    setPreviousTestResult(null);
    setLastResultFromCache(false);
    setAnalysisFromCache(false);
    setSuggestionsFromCache(false);
    setTestFromCache(false);
    setNotice(null);
  };

  const handleOpenPrompt = (item: SavedPrompt) => {
    hasUserEditedRef.current = true;
    setActivePromptId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setFields({ ...item.fields });
    setPromptText(item.promptText);
    setVariablesMeta(item.variables ?? []);

    const nextVarVals: Record<string, string> = {};
    for (const v of item.variables ?? []) {
      nextVarVals[v.name] = v.exampleValue;
    }
    setVariableValues(nextVarVals);
    setSampleInput('');
    resetTransientResults();
    onNavigate('builder');
  };

  const handleNewPrompt = () => {
    hasUserEditedRef.current = true;
    setActivePromptId(null);
    setTitle('');
    setCategory('General');
    setFields({ ...EMPTY_FIELDS });
    setPromptText('');
    setVariablesMeta([]);
    setVariableValues({});
    setSampleInput('');
    resetTransientResults();
    onNavigate('builder');
  };

  const buildSavedRecord = (
    id: string,
    overridePrompt?: string,
    overrideTitle?: string,
    createdAt?: string
  ): SavedPrompt => {
    const now = new Date().toISOString();
    const finalPrompt = overridePrompt ?? promptText;
    const detected = extractTemplateVariables(finalPrompt);
    const metaMap = new Map(variablesMeta.map((v) => [v.name, v]));
    const mergedVars: PromptVariable[] = detected.map((name) => ({
      name,
      description: metaMap.get(name)?.description || 'Template variable',
      exampleValue:
        variableValues[name] ?? metaMap.get(name)?.exampleValue ?? '',
    }));

    return {
      id,
      title: (overrideTitle ?? title).trim() || 'Untitled Prompt',
      category: category || 'General',
      fields: { ...fields },
      promptText: finalPrompt,
      variables: mergedVars,
      lastScore: analysis?.overallScore,
      createdAt: createdAt || now,
      updatedAt: now,
    };
  };

  const triggerSavedBadge = () => {
    setIsSavedFeedback(true);
    setTimeout(() => setIsSavedFeedback(false), 1600);
  };

  const handleSavePrompt = () => {
    if (!promptText.trim() && !hasAnyFields) {
      setNotice({
        kind: 'error',
        text: 'Add a prompt draft or parameter fields before saving.',
      });
      return;
    }
    setNotice(null);

    if (activePromptId) {
      const existing = library.find((p) => p.id === activePromptId);
      const updated = buildSavedRecord(
        activePromptId,
        undefined,
        undefined,
        existing?.createdAt
      );
      setLibrary((prev) => [
        updated,
        ...prev.filter((p) => p.id !== activePromptId),
      ]);
      triggerSavedBadge();
    } else {
      const newId = `prompt-${Date.now()}`;
      const created = buildSavedRecord(newId);
      setLibrary((prev) => [created, ...prev]);
      setActivePromptId(newId);
      triggerSavedBadge();
    }
  };

  useEffect(() => {
    registerSaveHandler(handleSavePrompt, Boolean(activePromptId), isSavedFeedback);
  });

  const handleSaveAsNew = () => {
    if (!promptText.trim() && !hasAnyFields) return;
    const newId = `prompt-${Date.now()}`;
    const baseTitle = title.trim() || 'Untitled Prompt';
    const copyTitle = `${baseTitle} (Copy)`;
    setTitle(copyTitle);
    const created = buildSavedRecord(newId, undefined, copyTitle);
    setLibrary((prev) => [created, ...prev]);
    setActivePromptId(newId);
    triggerSavedBadge();
  };

  const handleDeletePrompt = (id: string) => {
    setLibrary((prev) => prev.filter((item) => item.id !== id));
    if (activePromptId === id) {
      setActivePromptId(null);
    }
  };

  const handleRestoreStarters = () => {
    setLibrary(STARTER_PROMPTS);
    if (STARTER_PROMPTS[0]) {
      handleOpenPrompt(STARTER_PROMPTS[0]);
    }
  };

  const applySuiteResult = (
    result: Awaited<ReturnType<typeof runPromptSuiteApi>>,
    mode: 'generate' | 'improve'
  ) => {
    setPreviousPromptText(promptText.trim() ? promptText : null);
    setPromptText(result.prompt);
    if (mode === 'generate' && (!title.trim() || title === 'Untitled Prompt')) {
      setTitle(result.title || 'Generated Prompt');
    }
    if (result.category) {
      setCategory(result.category);
    }
    setRationale(result.rationale || null);
    setChangesSummary(mode === 'improve' ? result.changesSummary || [] : []);
    setVariablesMeta(result.suggestedVariables || []);

    setVariableValues((prev) => ({
      ...(result.variableValues || {}),
      ...prev,
    }));
    setSampleInput(result.sampleInput || '');

    setAnalysis(result.analysis);
    setSuggestions(result.suggestions || []);
    setSuggestionSnapshots({});

    if (testResult) {
      setPreviousTestResult(testResult);
    }
    setTestResult(result.testResult);

    setLastResultFromCache(result.fromCache);
    setAnalysisFromCache(result.fromCache);
    setSuggestionsFromCache(result.fromCache);
    setTestFromCache(result.fromCache);
    updateUsageSnapshot(result.usage);

    if (activePromptId && result.analysis) {
      setLibrary((prev) =>
        prev.map((item) =>
          item.id === activePromptId
            ? { ...item, lastScore: result.analysis.overallScore }
            : item
        )
      );
    }
  };

  const handleGenerate = async (extraNotes?: string) => {
    if (!requireSignInForAi('Gemini Generate')) return;
    const requestScope = targetScope;
    if (!requestScope || scopedState.ownerScope !== requestScope) return;

    const payload = {
      ...fields,
      mode: 'generate' as const,
      extraNotes,
    };
    const isCached = hasCachedAiAction('suite', payload);
    if (!isCached && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    setNotice(null);
    setIsGenerating(true);
    try {
      const result = await runPromptSuiteApi(payload);
      if (activeScopeRef.current !== requestScope) return;
      applySuiteResult(result, 'generate');
      if (!result.fromCache && !(result as { cachedOnServer?: boolean }).cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'Unable to generate prompt suite right now. Please try again shortly.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleImprove = async (goal?: string) => {
    if (!promptText.trim()) return;
    if (!requireSignInForAi('AI Prompt Improve')) return;
    const requestScope = targetScope;
    if (!requestScope || scopedState.ownerScope !== requestScope) return;

    const payload = {
      ...fields,
      mode: 'improve' as const,
      currentPrompt: promptText,
      extraNotes: goal,
    };
    const isCached = hasCachedAiAction('suite', payload);
    if (!isCached && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    setNotice(null);
    setIsImproving(true);
    try {
      const result = await runPromptSuiteApi(payload);
      if (activeScopeRef.current !== requestScope) return;
      applySuiteResult(result, 'improve');
      if (!result.fromCache && !(result as { cachedOnServer?: boolean }).cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'Unable to improve prompt right now. Please try again shortly.'
      );
    } finally {
      setIsImproving(false);
    }
  };

  const handleRevertImprove = () => {
    if (previousPromptText === null) return;
    setPromptText(previousPromptText);
    setPreviousPromptText(null);
    setChangesSummary([]);
  };

  const handleRunLocalCheck = () => {
    if (!promptText.trim()) return;
    setNotice(null);
    const localAnalysis = evaluatePromptLocally(promptText, fields);
    setAnalysis(localAnalysis);
    setAnalysisFromCache(false);
    onNavigate('analysis');
  };

  const handleRunLocalSuggestions = () => {
    if (!promptText.trim() && !hasAnyFields) return;
    setNotice(null);
    const localSugs = getLocalSuggestions(promptText, fields);
    setSuggestions(localSugs);
    setSuggestionSnapshots({});
    setSuggestionsFromCache(false);
    onNavigate('suggestions');
  };

  const handleRunAnalysis = async () => {
    if (!promptText.trim()) return;
    if (!requireSignInForAi('AI Prompt Analysis')) return;
    const requestScope = targetScope;
    if (!requestScope || scopedState.ownerScope !== requestScope) return;

    const payload = { ...fields, prompt: promptText };
    const isCached = hasCachedAiAction('analyze', payload);
    if (!isCached && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    setNotice(null);
    setIsAnalyzing(true);
    onNavigate('analysis');
    try {
      const result = await analyzePromptApi(payload);
      if (activeScopeRef.current !== requestScope) return;
      setAnalysis(result);
      setAnalysisFromCache(result.fromCache);
      updateUsageSnapshot(result.usage);
      if (!result.fromCache && !(result as { cachedOnServer?: boolean }).cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
      if (activePromptId) {
        setLibrary(
          (prev) =>
            prev.map((item) =>
              item.id === activePromptId
                ? { ...item, lastScore: result.overallScore }
                : item
            ),
          requestScope
        );
      }
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(err, 'Unable to score prompt right now. Please pause and retry.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleImproveFromGaps = async () => {
    if (!analysis || analysis.gaps.length === 0) return;
    const gapGoal = `Address these evaluation gaps: ${analysis.gaps.join('; ')}`;
    await handleImprove(gapGoal);
  };

  const handleRunSuggestions = async () => {
    if (!requireSignInForAi('AI Smart Suggestions')) return;
    const requestScope = targetScope;
    if (!requestScope || scopedState.ownerScope !== requestScope) return;

    const payload = { ...fields, prompt: promptText };
    const isCached = hasCachedAiAction('suggest', payload);
    if (!isCached && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    setNotice(null);
    setIsSuggesting(true);
    onNavigate('suggestions');
    try {
      const result = await suggestPromptApi(payload);
      if (activeScopeRef.current !== requestScope) return;
      setSuggestions(result.suggestions || []);
      setSuggestionsFromCache(result.fromCache);
      setSuggestionSnapshots({});
      updateUsageSnapshot(result.usage);
      if (!result.fromCache && !(result as { cachedOnServer?: boolean }).cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'Unable to load AI suggestions right now. Try Local Tips or pause briefly.'
      );
    } finally {
      setIsSuggesting(false);
    }
  };

  const handleApplySuggestion = (sug: SmartSuggestion) => {
    setSuggestionSnapshots((prev) => ({
      ...prev,
      [sug.id]: { promptText, fields: { ...fields } },
    }));

    if (sug.patchType === 'field_update' && sug.fieldTarget) {
      setFields((prev) => ({
        ...prev,
        [sug.fieldTarget!]: sug.patchText,
      }));
    } else if (sug.patchType === 'replace') {
      setPromptText(sug.patchText);
    } else {
      setPromptText((prev) =>
        prev.trim() ? `${prev.trimEnd()}\n\n${sug.patchText}` : sug.patchText
      );
    }

    setSuggestions((prev) =>
      prev.map((item) =>
        item.id === sug.id ? { ...item, applied: true } : item
      )
    );
  };

  const handleUndoSuggestion = (sugId: string) => {
    const snap = suggestionSnapshots[sugId];
    if (!snap) return;
    setPromptText(snap.promptText);
    setFields(snap.fields);
    setSuggestions((prev) =>
      prev.map((item) =>
        item.id === sugId ? { ...item, applied: false } : item
      )
    );
  };

  const handleAutoFillSamples = async () => {
    if (!promptText.trim()) return;
    setNotice(null);

    const vars = extractTemplateVariables(promptText);
    const metaMap = new Map(variablesMeta.map((v) => [v.name, v]));

    const localFilled: Record<string, string> = {};
    let missingCount = 0;
    for (const vName of vars) {
      const example = metaMap.get(vName)?.exampleValue?.trim();
      if (example) {
        localFilled[vName] = example;
      } else {
        missingCount++;
      }
    }

    if (vars.length > 0 && missingCount === 0) {
      setVariableValues((prev) => ({ ...prev, ...localFilled }));
      return;
    }

    if (!requireSignInForAi('AI Sample Input Generator')) return;
    const requestScope = targetScope;
    if (!requestScope || scopedState.ownerScope !== requestScope) return;

    const payload = {
      prompt: promptText,
      variables: vars,
      audience: fields.audience,
      task: fields.task,
    };
    const isCached = hasCachedAiAction('sample-input', payload);
    if (!isCached && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    setIsGeneratingSamples(true);
    try {
      const result = await generateSampleInputApi(payload);
      if (activeScopeRef.current !== requestScope) return;
      if (result.variableValues?.length) {
        const nextMap: Record<string, string> = {};
        for (const entry of result.variableValues) {
          nextMap[entry.name] = entry.value;
        }
        setVariableValues((prev) => ({ ...prev, ...localFilled, ...nextMap }));
      }
      if (result.sampleUserInput) {
        setSampleInput(result.sampleUserInput);
      }
      updateUsageSnapshot(result.usage);
      if (!result.fromCache && !(result as { cachedOnServer?: boolean }).cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'Unable to auto-fill sample inputs right now. You can type test values directly.'
      );
    } finally {
      setIsGeneratingSamples(false);
    }
  };

  const handleRunTest = async () => {
    if (!promptText.trim()) return;
    if (!requireSignInForAi('AI Prompt Testing')) return;
    const requestScope = targetScope;
    if (!requestScope || scopedState.ownerScope !== requestScope) return;

    const payload = {
      prompt: promptText,
      sampleInput,
      variableValues,
    };
    const isCached = hasCachedAiAction('test', payload);
    if (!isCached && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    setNotice(null);
    setIsTesting(true);
    onNavigate('test');
    try {
      const result = await testPromptApi(payload);
      if (activeScopeRef.current !== requestScope) return;
      if (testResult) {
        setPreviousTestResult(testResult);
      }
      setTestResult(result);
      setTestFromCache(result.fromCache);
      updateUsageSnapshot(result.usage);
      if (!result.fromCache && !(result as { cachedOnServer?: boolean }).cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'Unable to execute test run right now. Please pause briefly and try again.'
      );
    } finally {
      setIsTesting(false);
    }
  };

  const handleSendChat = async (message: string) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    if (!requireSignInForAi('Gemini Chat')) return;
    const requestScope = targetScope;
    if (!requestScope || scopedState.ownerScope !== requestScope) return;

    const recentHistory = chatMessages
      .filter((m) => !m.isPacingNotice)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    const payload = {
      message: trimmed,
      recentHistory,
      currentPrompt: promptText,
      fields,
    };

    const appendChatNotice = (friendlyText: string) => {
      if (activeScopeRef.current !== requestScope) return;
      setChatMessages(
        (prev) => [
          ...prev,
          {
            id: `msg-pace-${Date.now()}`,
            role: 'assistant',
            text: friendlyText,
            createdAt: new Date().toISOString(),
            isPacingNotice: true,
          },
        ],
        requestScope
      );
    };

    const isCached = hasCachedAiAction('chat', payload);
    if (!isCached && cooldownSeconds > 0) {
      const pacingText = buildPacingText(cooldownSeconds);
      setNotice({ kind: 'pacing', text: pacingText });
      appendChatNotice(pacingText);
      return;
    }

    setNotice(null);
    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, userMsg], requestScope);
    setIsChatting(true);

    try {
      const result = await sendChatMessageApi(payload);
      if (activeScopeRef.current !== requestScope) return;
      const assistantMsg: ChatMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        text: result.reply,
        refinedPrompt: result.refinedPrompt || undefined,
        suggestedTitle: result.suggestedTitle || undefined,
        createdAt: new Date().toISOString(),
        fromCache: result.fromCache,
      };
      setChatMessages((prev) => [...prev, assistantMsg], requestScope);
      updateUsageSnapshot(result.usage);
      if (!result.fromCache && !(result as { cachedOnServer?: boolean }).cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'Unable to get a reply from Gemini right now. Please pause a moment and try again.',
        appendChatNotice
      );
    } finally {
      setIsChatting(false);
    }
  };

  const handleClearChat = () => {
    setChatMessages([]);
    if (targetScope && targetScope !== 'guest') {
      clearScopedPromptChat(targetScope);
    }
  };

  const handleApplyChatPrompt = (refined: string, suggestedTitle?: string) => {
    setPreviousPromptText(promptText.trim() ? promptText : null);
    setPromptText(refined);
    if (suggestedTitle && (!title.trim() || title === 'Untitled Prompt')) {
      setTitle(suggestedTitle);
    }
    setLastResultFromCache(false);
    onNavigate('builder');
  };

  const handleSaveChatPromptToLibrary = (
    refined: string,
    suggestedTitle?: string
  ) => {
    const newId = `prompt-${Date.now()}`;
    const finalTitle =
      (suggestedTitle || '').trim() ||
      (title.trim() ? `${title.trim()} (Refined)` : 'Refined Prompt');
    const saved = buildSavedRecord(newId, refined, finalTitle);
    setLibrary((prev) => [saved, ...prev]);
    setActivePromptId(newId);
    setTitle(finalTitle);
    setPromptText(refined);
    triggerSavedBadge();
  };

  return (
    <div>
      <HeroBanner onNavigate={onNavigate} />

      {/* Mobile Section Switcher (< lg) */}
      <div className="mt-3.5 border-y border-white/[0.08] bg-[#0B0F19]/90 px-4 py-2.5 backdrop-blur-md lg:hidden">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.06] bg-[#111827] p-1">
          <button
            type="button"
            onClick={() => onMobileSectionChange('builder')}
            className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              mobileSection === 'builder'
                ? 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_14px_rgba(99,102,241,0.28)]'
                : 'text-slate-400 hover:bg-[#1E293B]/60 hover:text-slate-100'
            }`}
          >
            Builder
          </button>
          <button
            type="button"
            onClick={() => onMobileSectionChange('inspector')}
            className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              mobileSection === 'inspector'
                ? 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_14px_rgba(99,102,241,0.28)]'
                : 'text-slate-400 hover:bg-[#1E293B]/60 hover:text-slate-100'
            }`}
          >
            AI Studio
          </button>
          <button
            type="button"
            onClick={() => onMobileSectionChange('library')}
            className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              mobileSection === 'library'
                ? 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_14px_rgba(99,102,241,0.28)]'
                : 'text-slate-400 hover:bg-[#1E293B]/60 hover:text-slate-100'
            }`}
          >
            Library ({library.length})
          </button>
        </div>
      </div>

      {/* Main Content Workspace */}
      <div className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6 sm:py-6">
        {notice && (
          <div
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={`mb-5 flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm backdrop-blur-md ${
              notice.kind === 'pacing'
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {notice.kind === 'pacing' ? (
                <Clock
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                  aria-hidden="true"
                />
              ) : (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                  aria-hidden="true"
                />
              )}
              <p className="text-xs leading-relaxed sm:text-sm">
                {notice.text}
                {notice.kind === 'pacing' && cooldownSeconds > 0 && (
                  <span className="ml-1.5 font-mono font-semibold tabular-nums text-amber-300">
                    ({cooldownSeconds}s remaining)
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className={`rounded-lg p-1 transition-colors hover:text-white ${
                notice.kind === 'pacing'
                  ? 'text-amber-300 hover:bg-amber-500/20'
                  : 'text-rose-300 hover:bg-rose-500/20'
              }`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          {/* Prompt Library Sidebar */}
          <div
            className={`min-w-0 lg:w-[270px] xl:w-[285px] lg:shrink-0 lg:sticky lg:top-[76px] lg:h-[calc(100vh-100px)] ${
              mobileSection === 'library' ? 'block' : 'hidden lg:block'
            }`}
          >
            <PromptLibrary
              prompts={library}
              activePromptId={activePromptId}
              onOpenPrompt={handleOpenPrompt}
              onDeletePrompt={handleDeletePrompt}
              onNewPrompt={handleNewPrompt}
              onRestoreStarters={handleRestoreStarters}
              onNotifyCopied={notifyCopied}
            />
          </div>

          {/* Main 2-Column Studio Grid */}
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-5 xl:grid-cols-12">
            <div
              className={`min-w-0 xl:col-span-7 ${
                mobileSection === 'builder' ? 'block' : 'hidden lg:block'
              }`}
            >
              <PromptBuilder
                title={title}
                category={category}
                fields={fields}
                promptText={promptText}
                previousPromptText={previousPromptText}
                rationale={rationale}
                changesSummary={changesSummary}
                lastResultFromCache={lastResultFromCache}
                isGenerating={isGenerating}
                isImproving={isImproving}
                cooldownSeconds={cooldownSeconds}
                hasActiveSavedId={Boolean(activePromptId)}
                onTitleChange={(val) => {
                  hasUserEditedRef.current = true;
                  setTitle(val);
                }}
                onCategoryChange={(val) => {
                  hasUserEditedRef.current = true;
                  setCategory(val);
                }}
                onFieldChange={handleFieldChange}
                onPromptTextChange={(val) => {
                  hasUserEditedRef.current = true;
                  setPromptText(val);
                }}
                onGenerate={handleGenerate}
                onImprove={handleImprove}
                onLocalCheck={handleRunLocalCheck}
                onRevertImprove={handleRevertImprove}
                onSaveAsNew={handleSaveAsNew}
                onResetDraft={handleNewPrompt}
                onNotifyCopied={notifyCopied}
                isAuthenticated={Boolean(user)}
              />
            </div>

            <div
              className={`min-w-0 xl:col-span-5 ${
                mobileSection === 'inspector' ? 'block' : 'hidden lg:block'
              }`}
            >
              <PromptInspector
                activeTab={inspectorTab}
                onTabChange={(tab) => {
                  onInspectorTabChange(tab);
                  onNavigate(tab);
                }}
                promptText={promptText}
                hasFields={hasAnyFields}
                variablesMeta={variablesMeta}
                variableValues={variableValues}
                sampleInput={sampleInput}
                onVariableValueChange={(name, value) =>
                  setVariableValues((prev) => ({ ...prev, [name]: value }))
                }
                onSampleInputChange={setSampleInput}
                analysis={analysis}
                suggestions={suggestions}
                testResult={testResult}
                previousTestResult={previousTestResult}
                chatMessages={chatMessages}
                isAnalyzing={isAnalyzing}
                isSuggesting={isSuggesting}
                isGeneratingSamples={isGeneratingSamples}
                isTesting={isTesting}
                isImproving={isImproving}
                isChatting={isChatting}
                cooldownSeconds={cooldownSeconds}
                analysisFromCache={analysisFromCache}
                suggestionsFromCache={suggestionsFromCache}
                testFromCache={testFromCache}
                onRunAnalysis={handleRunAnalysis}
                onRunLocalAnalysis={handleRunLocalCheck}
                onRunSuggestions={handleRunSuggestions}
                onRunLocalSuggestions={handleRunLocalSuggestions}
                onApplySuggestion={handleApplySuggestion}
                onUndoSuggestion={handleUndoSuggestion}
                onImproveFromGaps={handleImproveFromGaps}
                onAutoFillSamples={handleAutoFillSamples}
                onRunTest={handleRunTest}
                onSendChat={handleSendChat}
                onClearChat={handleClearChat}
                onApplyChatPrompt={handleApplyChatPrompt}
                onSaveChatPromptToLibrary={handleSaveChatPromptToLibrary}
                onNotifyCopied={notifyCopied}
                isAuthenticated={Boolean(user)}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
