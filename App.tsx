import React, { useState, useEffect, useRef } from 'react';
import { Layout } from './components/Layout';
import { Typewriter } from './components/Typewriter';
import { VoiceInput } from './components/VoiceInput';
import { Fingerprint } from './components/Fingerprint';
import { SecureImage } from './components/SecureImage';
import { GameState, GamePhase, Suspect, Clue, ClueType } from './types';
import { generateCase, generateSuspectImage, chatWithSuspect, getGameHint } from './services/geminiService';

// Constants
const QUESTIONS_PER_ROUND_LIMIT = 6; 
const SAVE_KEY = 'noir_detective_autosave_v1';
const AUTOSAVE_INTERVAL_MS = 120000; // 2 minutes

type SidebarTab = 'evidence' | 'suspects' | 'notebook';

interface SaveMetadata {
    title: string;
    round: number;
    timestamp: number;
}

const App: React.FC = () => {
  // State
  const [state, setState] = useState<GameState>({
    phase: GamePhase.SETUP,
    currentRound: 1,
    caseData: null,
    inventory: [],
    unlockedClues: [],
    notebook: '',
    interrogationCount: 0,
    currentInterrogationSuspectId: null,
    chatHistory: {},
    accusationSuspectId: null,
    accusationMotive: '',
    hint: null,
  });

  const [loadingMsg, setLoadingMsg] = useState('Загрузка AI Детектива...');
  
  // Save State
  const [hasSave, setHasSave] = useState(false);
  const [saveMeta, setSaveMeta] = useState<SaveMetadata | null>(null);
  
  const [selectedClue, setSelectedClue] = useState<Clue | null>(null);
  const [selectedSuspect, setSelectedSuspect] = useState<Suspect | null>(null);
  const [tempClueSelection, setTempClueSelection] = useState<string[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [chatProcessing, setChatProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('notebook');
  const [loadingHint, setLoadingHint] = useState(false);
  const [suspectMood, setSuspectMood] = useState<string>('Спокоен');
  
  // UI State
  const [unlockPasswordInput, setUnlockPasswordInput] = useState('');
  const [unlockError, setUnlockError] = useState(false);
  const [showLockedHint, setShowLockedHint] = useState(false); // State for local clue hint
  const [sidebarWidth, setSidebarWidth] = useState(400);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Refs for Auto-save (to access state inside interval without resetting it)
  const stateRef = useRef(state);

  // Sync ref with state
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Check for save on mount
  useEffect(() => {
    try {
        const saved = localStorage.getItem(SAVE_KEY);
        if (saved) {
            const parsed = JSON.parse(saved);
            // Basic validation
            if (parsed && parsed.caseData && parsed.phase !== GamePhase.SETUP && parsed.phase !== GamePhase.REVEAL) {
                setHasSave(true);
                setSaveMeta({
                    title: parsed.caseData.title || 'Неизвестное дело',
                    round: parsed.currentRound || 1,
                    timestamp: Date.now()
                });
            }
        }
    } catch (e) {
        console.error("Error reading save file:", e);
    }
  }, []);

  // Auto-save Interval & Unload Handler
  useEffect(() => {
    const saveGame = () => {
        const current = stateRef.current;
        // Don't save if in setup, loading, or if game is over (reveal)
        if (current.phase !== GamePhase.SETUP && 
            current.phase !== GamePhase.LOADING && 
            current.phase !== GamePhase.REVEAL && 
            current.caseData) {
            
            try {
                localStorage.setItem(SAVE_KEY, JSON.stringify(current));
                console.log(`[AutoSave] Game saved at ${new Date().toLocaleTimeString()}`);
            } catch (e) {
                console.error("Auto-save failed:", e);
            }
        }
    };

    const intervalId = setInterval(saveGame, AUTOSAVE_INTERVAL_MS);

    const handleBeforeUnload = () => {
        saveGame();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
        clearInterval(intervalId);
        window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const resumeGame = () => {
      try {
          const saved = localStorage.getItem(SAVE_KEY);
          if (saved) {
              const parsed = JSON.parse(saved);
              setState(parsed);
              // Restore hints/logs if needed, mostly state is enough
          }
      } catch (e) {
          console.error("Failed to resume:", e);
          alert("Не удалось загрузить сохранение. Файл поврежден.");
      }
  };

  // Initial Case Generation
  const startGame = async () => {
    // 1. Clear UI States
    setSelectedClue(null);
    setSelectedSuspect(null);
    setTempClueSelection([]);
    setInputMessage('');
    setChatProcessing(false);
    setActiveTab('notebook');
    setLoadingHint(false);
    setSuspectMood('Спокоен');
    
    // Clear save when starting fresh
    localStorage.removeItem(SAVE_KEY);
    setHasSave(false);
    
    // 2. Reset Game State to Loading
    setState({
        phase: GamePhase.LOADING,
        currentRound: 1,
        caseData: null,
        inventory: [],
        unlockedClues: [],
        notebook: '',
        interrogationCount: 0,
        currentInterrogationSuspectId: null,
        chatHistory: {},
        accusationSuspectId: null,
        accusationMotive: '',
        hint: null,
    });

    try {
      setLoadingMsg("Изучение полицейских сводок...");
      const caseData = await generateCase();
      
      setLoadingMsg("Сбор биометрических данных...");
      const suspectsWithImages = [...caseData.suspects];
      
      // Auto-fill notebook with case details
      const initialNotebookEntry = `ДЕЛО: ${caseData.title}\n-----------------------------------\n\nИСХОДНЫЕ ДАННЫЕ:\n${caseData.crimeDetails}\n\nЗАДАЧА: Найти убийцу среди 4 подозреваемых.\n\nЗАМЕТКИ:\n- `;

      setState(prev => ({ 
        ...prev, 
        caseData: { ...caseData, suspects: suspectsWithImages }, 
        phase: GamePhase.INTRO,
        chatHistory: caseData.suspects.reduce((acc, s) => ({...acc, [s.id]: []}), {}),
        notebook: initialNotebookEntry
      }));

      // Generate images
      caseData.suspects.forEach(async (suspect, index) => {
        const url = await generateSuspectImage(suspect);
        setState(prev => {
           if (!prev.caseData) return prev;
           const newSuspects = [...prev.caseData.suspects];
           if (newSuspects[index]) {
             newSuspects[index] = { ...newSuspects[index], imageUrl: url };
           }
           return { ...prev, caseData: { ...prev.caseData, suspects: newSuspects } };
        });
      });

    } catch (error) {
      console.error(error);
      setLoadingMsg("Ошибка: Не удалось получить доступ к архиву.");
    }
  };

  const requestHint = async () => {
    if (loadingHint) return;
    setLoadingHint(true);
    const hintText = await getGameHint(state);
    setState(prev => ({ ...prev, hint: hintText }));
    setLoadingHint(false);
    
    // Auto-clear hint
    setTimeout(() => {
       setState(prev => ({ ...prev, hint: null }));
    }, 15000);
  };

  const addToNotebook = (text: string) => {
    const timestamp = new Date().toLocaleTimeString('ru-RU', {hour: '2-digit', minute:'2-digit'});
    setState(prev => ({
        ...prev,
        notebook: prev.notebook + `\n[${timestamp}] ${text}\n`
    }));
    setActiveTab('notebook');
  };

  // Phase Transitions
  const startRound = () => {
    if (state.currentRound === 1) {
      const r1Clues = state.caseData?.clues.filter(c => c.round === 1) || [];
      const r1Ids = r1Clues.map(c => c.id);
      setState(prev => ({
        ...prev,
        inventory: [...prev.inventory, ...r1Ids],
        phase: GamePhase.ROUND_ANALYSIS
      }));
    } else if (state.currentRound <= 4) {
      setState(prev => ({ ...prev, phase: GamePhase.ROUND_EVIDENCE_CHOICE }));
    } else {
      setState(prev => ({ ...prev, phase: GamePhase.FINAL_ROUND_CHOICE }));
    }
  };

  const handleClueSelection = (clueId: string) => {
    const limit = state.currentRound === 5 ? 1 : 2;
    if (tempClueSelection.includes(clueId)) {
      setTempClueSelection(prev => prev.filter(id => id !== clueId));
    } else if (tempClueSelection.length < limit) {
      setTempClueSelection(prev => [...prev, clueId]);
    }
  };

  const confirmClues = () => {
    setState(prev => ({
      ...prev,
      inventory: [...prev.inventory, ...tempClueSelection],
      phase: GamePhase.ROUND_ANALYSIS
    }));
    setTempClueSelection([]);
  };

  const enterInterrogation = (suspectId: string) => {
    setSuspectMood('Спокоен'); // Reset mood on new chat
    setState(prev => ({
      ...prev,
      phase: GamePhase.ROUND_INTERROGATION_CHAT,
      currentInterrogationSuspectId: suspectId,
      interrogationCount: 0
    }));
  };

  const handleSendMessage = async (overrideMessage?: string) => {
    if ((!inputMessage.trim() && !overrideMessage) || !state.currentInterrogationSuspectId || !state.caseData) return;
    
    const suspect = state.caseData.suspects.find(s => s.id === state.currentInterrogationSuspectId);
    if (!suspect) return;

    setChatProcessing(true);
    const userMsg = overrideMessage || inputMessage;
    if (!overrideMessage) setInputMessage(''); 

    const currentHistory = state.chatHistory[suspect.id] || [];
    const newHistory = [...currentHistory, { role: 'user' as const, text: userMsg }];

    setState(prev => ({
      ...prev,
      chatHistory: {
        ...prev.chatHistory,
        [suspect.id]: newHistory
      }
    }));

    // Get gathered clues details for context
    const gatheredClues = state.caseData.clues.filter(c => state.inventory.includes(c.id));
    
    const fullResponse = await chatWithSuspect(suspect, newHistory, userMsg, gatheredClues);
    
    // Parse Mood from response [MOOD: Angry] Text...
    let cleanResponse = fullResponse;
    const moodMatch = fullResponse.match(/^\[MOOD:\s*(.*?)\]/i);
    if (moodMatch) {
        setSuspectMood(moodMatch[1]);
        cleanResponse = fullResponse.replace(/^\[MOOD:\s*.*?\]\s*/i, '');
    }

    setState(prev => {
      const updatedHistory = [...newHistory, { role: 'model' as const, text: cleanResponse }];
      return {
        ...prev,
        chatHistory: { ...prev.chatHistory, [suspect.id]: updatedHistory },
        interrogationCount: prev.interrogationCount + 1
      };
    });
    setChatProcessing(false);
  };

  const endInterrogation = () => {
    if (state.currentRound < 4) {
      setState(prev => ({
        ...prev,
        currentRound: prev.currentRound + 1,
        phase: GamePhase.ROUND_EVIDENCE_CHOICE, 
        currentInterrogationSuspectId: null
      }));
    } else if (state.currentRound === 4) {
       setState(prev => ({
        ...prev,
        currentRound: 5,
        phase: GamePhase.FINAL_ROUND_CHOICE,
        currentInterrogationSuspectId: null
      }));
    } else {
        setState(prev => ({ ...prev, currentInterrogationSuspectId: null, phase: GamePhase.FINAL_ACCUSATION }));
    }
  };

  const submitAccusation = () => {
    // When game ends, clear save so they can't resume a finished game
    localStorage.removeItem(SAVE_KEY);
    setState(prev => ({ ...prev, phase: GamePhase.REVEAL }));
  };

  // --- LOCKED CLUE LOGIC ---
  const attemptUnlock = () => {
      if (!selectedClue || !selectedClue.password) return;
      
      const input = unlockPasswordInput.trim().toLowerCase();
      const pass = selectedClue.password.trim().toLowerCase();
      
      if (input === pass) {
          setState(prev => ({
              ...prev,
              unlockedClues: [...prev.unlockedClues, selectedClue.id]
          }));
          setUnlockPasswordInput('');
          setUnlockError(false);
          // Auto-add note about unlock
          addToNotebook(`Взломан объект: ${selectedClue.name}. Доступ к содержимому получен.`);
      } else {
          setUnlockError(true);
      }
  };

  // --- RENDER HELPERS ---

  const renderSidebar = () => (
    <>
      <div className="flex bg-noir-dark border-b border-gray-700 shrink-0">
          <button 
            onClick={() => setActiveTab('notebook')}
            className={`flex-1 py-3 text-xs uppercase tracking-widest font-bold ${activeTab === 'notebook' ? 'text-amber-500 border-b-2 border-amber-500 bg-zinc-800' : 'text-gray-500 hover:text-gray-300'}`}
          >
            Блокнот
          </button>
          <button 
            onClick={() => setActiveTab('evidence')}
            className={`flex-1 py-3 text-xs uppercase tracking-widest font-bold ${activeTab === 'evidence' ? 'text-amber-500 border-b-2 border-amber-500 bg-zinc-800' : 'text-gray-500 hover:text-gray-300'}`}
          >
            Улики
          </button>
          <button 
            onClick={() => setActiveTab('suspects')}
            className={`flex-1 py-3 text-xs uppercase tracking-widest font-bold ${activeTab === 'suspects' ? 'text-amber-500 border-b-2 border-amber-500 bg-zinc-800' : 'text-gray-500 hover:text-gray-300'}`}
          >
            Досье
          </button>
      </div>

      <div className="flex-1 overflow-hidden flex flex-col min-h-0">
          {activeTab === 'notebook' && (
              <div className="flex-1 flex flex-col h-full bg-[#1e1e1e]">
                  <div className="p-2 bg-zinc-800 flex gap-2 border-b border-gray-700 overflow-x-auto shrink-0">
                      <button onClick={() => addToNotebook('')} className="px-2 py-1 bg-gray-700 text-xs text-white rounded hover:bg-gray-600">+ Время</button>
                      <button onClick={() => setState(prev => ({...prev, notebook: prev.notebook + '\n- '}))} className="px-2 py-1 bg-gray-700 text-xs text-white rounded hover:bg-gray-600">• Список</button>
                      <button onClick={() => setState(prev => ({...prev, notebook: prev.notebook + '\n# '}))} className="px-2 py-1 bg-gray-700 text-xs text-white rounded hover:bg-gray-600">H1</button>
                      <div className="border-l border-gray-600 mx-1"></div>
                      <button onClick={() => setState(prev => ({...prev, notebook: ''}))} className="px-2 py-1 bg-red-900/50 text-xs text-red-300 rounded hover:bg-red-900">Очистить</button>
                  </div>
                  <textarea 
                    className="flex-1 w-full bg-[#1e1e1e] text-sm text-gray-300 p-4 resize-none focus:outline-none font-mono leading-relaxed"
                    placeholder="Заметки следователя..."
                    value={state.notebook}
                    onChange={(e) => setState(prev => ({ ...prev, notebook: e.target.value }))}
                  />
                  <div className="p-2 border-t border-gray-700 text-xs text-gray-500 text-center shrink-0">
                    Используйте этот блокнот для записи своих версий.
                  </div>
              </div>
          )}

          {activeTab === 'evidence' && (
              <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-2">
                {state.inventory.length === 0 && <p className="text-xs text-gray-600 italic text-center mt-10">Улики еще не найдены.</p>}
                {state.caseData?.clues
                    .filter(c => state.inventory.includes(c.id))
                    .map(clue => {
                        const isUnlocked = !clue.isLocked || state.unlockedClues.includes(clue.id);
                        return (
                            <div 
                                key={clue.id} 
                                onClick={() => { 
                                    setSelectedClue(clue); 
                                    setUnlockPasswordInput(''); 
                                    setUnlockError(false);
                                    setShowLockedHint(false);
                                    // Sidebar remains open
                                }}
                                className={`p-3 bg-zinc-800 border-l-2 ${selectedClue?.id === clue.id ? 'border-amber-500 bg-zinc-700' : 'border-gray-600'} cursor-pointer hover:bg-zinc-700 text-sm flex flex-col gap-1 transition-colors`}
                            >
                                <div className="flex justify-between items-center">
                                    <span className={`font-bold ${isUnlocked ? 'text-gray-200' : 'text-gray-400'}`}>{clue.name}</span>
                                    {clue.isLocked && (
                                        <span className="text-xs">
                                            {isUnlocked ? '🔓' : '🔒'}
                                        </span>
                                    )}
                                </div>
                                <div className="text-xs text-gray-500 uppercase flex justify-between">
                                    <span>{clue.type}</span>
                                    {isUnlocked && clue.isLocked && <span className="text-green-500 font-bold text-[10px]">ВЗЛОМАНО</span>}
                                </div>
                            </div>
                        );
                    })
                }
              </div>
          )}

          {activeTab === 'suspects' && (
              <div className="flex-1 overflow-y-auto custom-scrollbar p-4">
                {state.phase === GamePhase.INTRO ? (
                    <div className="flex flex-col items-center justify-center text-gray-500 h-full p-4 text-center">
                        <span className="text-2xl mb-2">🔒</span>
                        <p className="text-sm">Досье подозреваемых недоступны до начала расследования.</p>
                        <p className="text-xs mt-2 text-gray-600">Ознакомьтесь с первичным отчетом.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-3">
                        {state.caseData?.suspects.map(suspect => (
                            <div 
                               key={suspect.id} 
                               className="flex flex-col bg-zinc-800 border border-gray-700 hover:border-amber-500 transition-all cursor-pointer rounded-sm overflow-hidden" 
                               onClick={() => { 
                                   setSelectedSuspect(suspect);
                                   // Sidebar remains open
                               }}
                            > 
                               <div className="aspect-[4/5] w-full overflow-hidden">
                                   <SecureImage 
                                    src={suspect.imageUrl || "https://picsum.photos/100"} 
                                    alt={suspect.name}
                                    seed={suspect.id}
                                    className="w-full h-full object-cover transition-all"
                                   />
                               </div>
                               <div className="p-2 bg-zinc-900/90 flex-1 flex flex-col justify-center border-t border-gray-700">
                                   <div className="text-xs font-bold text-white truncate text-center">{suspect.name}</div>
                                   <div className="text-[10px] text-gray-400 truncate text-center uppercase tracking-wide">{suspect.archetype}</div>
                               </div>
                            </div>
                        ))}
                    </div>
                )}
              </div>
          )}
      </div>
      
      {/* Hint Area at bottom of sidebar */}
      <div className="p-4 bg-noir-dark border-t border-gray-700 shrink-0">
         <button 
           onClick={requestHint} 
           disabled={loadingHint}
           className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 border border-gray-600 text-amber-500 text-sm uppercase tracking-widest font-bold flex items-center justify-center gap-2"
         >
           {loadingHint ? (
             <span className="animate-pulse">Думаю...</span>
           ) : (
             <>
               <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
               </svg>
               Запросить подсказку
             </>
           )}
         </button>
      </div>
    </>
  );

  const renderContent = () => {
    switch (state.phase) {
      case GamePhase.SETUP:
        return (
          <div className="flex flex-col items-center justify-center h-full space-y-8 bg-noir-dark text-paper p-4 md:p-12 text-center overflow-y-auto">
            <h1 className="text-4xl md:text-6xl font-serif tracking-tighter text-amber-600/80 mb-2 md:mb-4">CRIME SCENE AI</h1>
            <p className="max-w-xl text-sm md:text-lg text-gray-400 font-light">
               Уникальные детективные сценарии на основе генеративного ИИ. Каждое дело — новое расследование в реальном времени.
            </p>

            <div className="flex flex-col gap-4 w-full max-w-sm">
                {hasSave && saveMeta && (
                    <button 
                        onClick={resumeGame}
                        className="w-full px-8 py-4 border border-amber-600 bg-amber-900/20 text-amber-500 hover:bg-amber-900/40 transition-all text-left group animate-fade-in relative overflow-hidden"
                    >
                        <div className="absolute top-0 left-0 w-1 h-full bg-amber-600"></div>
                        <div className="text-[10px] uppercase text-gray-400 mb-1 group-hover:text-amber-300 tracking-widest">Обнаружено сохранение</div>
                        <div className="font-bold text-lg truncate group-hover:underline">{saveMeta.title}</div>
                        <div className="flex justify-between mt-2 text-xs text-gray-500 font-mono">
                            <span>РАУНД: {saveMeta.round}</span>
                            <span>АВТОСОХРАНЕНИЕ</span>
                        </div>
                    </button>
                )}

                <button 
                    onClick={startGame}
                    className="px-8 py-4 border border-zinc-700 bg-zinc-800 text-gray-300 hover:bg-zinc-700 hover:text-white transition-all uppercase tracking-widest text-sm font-bold w-full"
                >
                  {hasSave ? "Начать новое дело (Стереть прогресс)" : "Новое расследование"}
                </button>
            </div>
          </div>
        );
      case GamePhase.LOADING:
        return (
          <div className="flex flex-col items-center justify-center h-full text-amber-600 animate-pulse p-4">
            <div className="text-lg md:text-2xl font-mono mb-4 text-center">{loadingMsg}</div>
            <div className="w-full max-w-xs md:w-64 h-1 bg-gray-800 rounded overflow-hidden">
                <div className="h-full bg-amber-700 animate-progress"></div>
            </div>
            {loadingMsg.includes("Ошибка") && (
                 <button onClick={() => window.location.reload()} className="mt-4 text-sm underline text-gray-500">Перезагрузить</button>
            )}
          </div>
        );

      case GamePhase.INTRO:
        return (
          <div className="p-6 md:p-12 overflow-y-auto max-w-4xl mx-auto h-full pb-20 md:pb-12">
             <h1 className="text-2xl md:text-4xl font-serif text-paper mb-6 border-b border-gray-700 pb-4">{state.caseData?.title}</h1>
             <div className="bg-zinc-800 p-4 md:p-6 rounded-sm border-l-4 border-red-900 mb-8">
                <h3 className="text-red-500 uppercase tracking-widest text-sm font-bold mb-2">ПОЛИЦЕЙСКИЙ ОТЧЕТ</h3>
                <p className="text-gray-300 font-mono text-xs md:text-sm leading-relaxed whitespace-pre-wrap">{state.caseData?.crimeDetails}</p>
             </div>
             <button 
                onClick={startRound}
                className="w-full md:w-auto px-6 py-3 md:py-2 bg-gray-700 hover:bg-gray-600 text-white rounded shadow-lg uppercase text-sm font-bold"
             >
                Начать осмотр места преступления
             </button>
          </div>
        );

      case GamePhase.ROUND_EVIDENCE_CHOICE:
      case GamePhase.FINAL_ROUND_CHOICE:
        const roundClues = state.caseData?.clues.filter(c => c.round === state.currentRound) || [];
        const limit = state.currentRound === 5 ? 1 : 2;
        return (
            <div className="p-4 md:p-12 h-full flex flex-col pb-24 md:pb-4 overflow-y-auto">
                <div className="shrink-0">
                    <h2 className="text-xl md:text-2xl text-paper mb-2">Раунд {state.currentRound}: Сбор улик</h2>
                    <p className="text-sm md:text-base text-gray-400 mb-6 md:mb-8">Осмотрите место происшествия. Выберите {limit} {limit > 1 ? 'объекта' : 'объект'} для изъятия и анализа.</p>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6 shrink-0">
                    {roundClues.map(clue => (
                        <div 
                            key={clue.id}
                            onClick={() => handleClueSelection(clue.id)}
                            className={`p-4 md:p-6 border rounded cursor-pointer transition-all min-h-[160px] md:h-64 flex flex-col justify-between ${
                                tempClueSelection.includes(clue.id) 
                                    ? 'border-amber-500 bg-amber-900/10' 
                                    : 'border-gray-700 bg-zinc-800/50 hover:bg-zinc-800'
                            }`}
                        >
                            <div>
                                <div className="text-xs uppercase text-gray-500 mb-1">{clue.type}</div>
                                <h3 className="text-lg md:text-xl font-bold text-gray-200 mb-2">{clue.obfuscatedName}</h3>
                                <p className="text-xs md:text-sm text-gray-400 italic">"{clue.description}"</p>
                            </div>
                            <div className="text-right mt-2">
                                {tempClueSelection.includes(clue.id) && <span className="text-amber-500 font-bold text-xs">ВЫБРАНО</span>}
                            </div>
                        </div>
                    ))}
                </div>
                
                <div className="mt-8 pt-6 flex justify-end pb-12 md:pb-0">
                    <button 
                        onClick={confirmClues}
                        disabled={tempClueSelection.length !== limit}
                        className={`w-full md:w-auto px-8 py-4 md:py-3 font-bold uppercase tracking-widest transition-all ${
                            tempClueSelection.length === limit 
                            ? 'bg-amber-700 hover:bg-amber-600 text-white' 
                            : 'bg-gray-800 text-gray-500 cursor-not-allowed'
                        }`}
                    >
                        Отправить в лабораторию
                    </button>
                </div>
            </div>
        );

      case GamePhase.ROUND_ANALYSIS:
        return (
            <div className="p-4 md:p-12 h-full flex flex-col items-center justify-center space-y-8 overflow-y-auto pb-24">
                <div className="text-center">
                    <h2 className="text-2xl md:text-3xl text-paper mb-4">Результаты анализа получены</h2>
                    <p className="text-sm md:text-base text-gray-400 max-w-lg mx-auto">
                        Криминалисты обработали улики. Данные доступны в боковой панели. Вызовите подозреваемого на допрос.
                    </p>
                </div>
                
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 w-full max-w-4xl">
                    {state.caseData?.suspects.map(suspect => {
                        const hasChatted = (state.chatHistory[suspect.id] || []).length > 0;
                        const isLocked = hasChatted && state.currentRound < 5;

                        return (
                            <button
                                key={suspect.id}
                                disabled={isLocked}
                                onClick={() => enterInterrogation(suspect.id)}
                                className={`group relative aspect-[3/4] overflow-hidden border-2 transition-all ${
                                    isLocked ? 'border-gray-800 grayscale cursor-not-allowed opacity-50' : 'border-gray-600 hover:border-amber-500'
                                }`}
                            >
                                <SecureImage 
                                    src={suspect.imageUrl || ''} 
                                    alt={suspect.name}
                                    seed={suspect.id}
                                    className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-transparent opacity-90"></div>
                                <div className="absolute bottom-0 w-full p-2 md:p-3">
                                    <div className="text-sm md:text-lg font-bold text-white truncate">{suspect.name}</div>
                                    <div className="text-[10px] md:text-xs text-gray-400 truncate">{suspect.archetype}</div>
                                    {isLocked && <div className="text-red-500 text-[10px] md:text-xs mt-1 font-mono uppercase">[НЕДОСТУПЕН]</div>}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>
        );

      case GamePhase.ROUND_INTERROGATION_CHAT:
        const suspect = state.caseData?.suspects.find(s => s.id === state.currentInterrogationSuspectId);
        if (!suspect) return <div>Ошибка</div>;
        const messages = state.chatHistory[suspect.id] || [];
        const questionsLeft = QUESTIONS_PER_ROUND_LIMIT - state.interrogationCount;
        const gatheredClues = state.caseData.clues.filter(c => state.inventory.includes(c.id) && (!c.isLocked || state.unlockedClues.includes(c.id)));

        return (
            <div className="h-full flex flex-col bg-zinc-900 relative">
                {/* Header */}
                <div className="p-4 border-b border-gray-700 bg-noir-dark flex justify-between items-center shrink-0">
                    <div className="flex items-center gap-3 md:gap-4">
                        <SecureImage 
                            src={suspect.imageUrl || ''} 
                            alt="avatar"
                            seed={suspect.id}
                            className="w-10 h-10 md:w-12 md:h-12 rounded-full border border-gray-600 object-cover"
                        />
                        <div>
                            <h2 className="text-sm md:text-xl text-white font-bold truncate max-w-[120px] md:max-w-none">{suspect.name}</h2>
                            <div className="flex gap-2 items-center">
                                <p className="text-[10px] md:text-xs text-gray-400 uppercase tracking-wide">Допрос</p>
                                <span className={`text-[10px] uppercase font-bold px-1 rounded ${
                                    suspectMood === 'Злится' ? 'bg-red-900 text-red-300' :
                                    suspectMood === 'Нервничает' ? 'bg-orange-900 text-orange-300' :
                                    suspectMood === 'Спокоен' ? 'bg-blue-900 text-blue-300' :
                                    'bg-gray-700 text-gray-300'
                                }`}>
                                    {suspectMood}
                                </span>
                            </div>
                        </div>
                    </div>
                    <div className="text-right">
                         <div className={`text-lg md:text-2xl font-mono font-bold ${questionsLeft < 2 ? 'text-red-500' : 'text-amber-500'}`}>
                            {questionsLeft}
                         </div>
                         <div className="text-[8px] md:text-xs text-gray-500 uppercase">Вопросов</div>
                    </div>
                </div>

                {/* Chat Area */}
                <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4 custom-scrollbar bg-zinc-900/50 pb-24 md:pb-6">
                    {messages.map((msg, idx) => (
                        <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-[85%] md:max-w-[80%] p-3 md:p-4 rounded shadow-lg text-sm md:text-base ${
                                msg.role === 'user' 
                                    ? 'bg-zinc-700 text-white rounded-br-none' 
                                    : 'bg-paper text-ink rounded-bl-none font-serif'
                            }`}>
                                {msg.text}
                            </div>
                        </div>
                    ))}
                    {chatProcessing && (
                         <div className="flex justify-start">
                            <div className="bg-paper text-ink p-3 md:p-4 rounded rounded-bl-none font-serif italic animate-pulse text-sm">
                                ...думает...
                            </div>
                        </div>
                    )}
                    {/* Spacer for bottom bar on mobile */}
                    <div className="h-2 md:h-0"></div>
                </div>

                {/* Input Area */}
                <div className="bg-noir-dark border-t border-gray-700 shrink-0 z-20 flex flex-col">
                    {/* Clue Quick Bar */}
                    {questionsLeft > 0 && gatheredClues.length > 0 && (
                        <div className="px-3 pt-2 pb-1 overflow-x-auto whitespace-nowrap custom-scrollbar flex gap-2">
                             <span className="text-xs text-gray-500 self-center uppercase mr-2 font-bold sticky left-0 bg-noir-dark">Предъявить:</span>
                             {gatheredClues.map(clue => (
                                 <button
                                    key={clue.id}
                                    disabled={chatProcessing}
                                    onClick={() => handleSendMessage(`*Показывает улику: ${clue.name}*`)}
                                    className="px-2 py-1 bg-zinc-800 border border-gray-600 rounded text-xs text-gray-300 hover:bg-zinc-700 hover:border-amber-500 transition-colors shrink-0"
                                 >
                                     {clue.name}
                                 </button>
                             ))}
                        </div>
                    )}

                    <div className="p-3 md:p-4 flex gap-2 md:gap-4 items-center">
                        {questionsLeft > 0 ? (
                            <>
                                <input 
                                    type="text" 
                                    className="flex-1 bg-zinc-800 border border-gray-600 text-white p-3 rounded focus:outline-none focus:border-amber-600 text-sm md:text-base"
                                    placeholder="Задайте вопрос..."
                                    value={inputMessage}
                                    onChange={(e) => setInputMessage(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                                    disabled={chatProcessing}
                                />
                                <VoiceInput onTranscript={(text) => setInputMessage(text)} disabled={chatProcessing} />
                                <button 
                                    onClick={() => handleSendMessage()}
                                    disabled={!inputMessage.trim() || chatProcessing}
                                    className="px-3 py-3 md:px-6 bg-amber-700 hover:bg-amber-600 text-white rounded font-bold uppercase disabled:opacity-50 text-xs md:text-base"
                                >
                                    <span className="hidden md:inline">Спросить</span>
                                    <span className="md:hidden">➤</span>
                                </button>
                            </>
                        ) : (
                            <div className="flex-1 flex justify-between items-center gap-2">
                                <p className="text-red-400 italic text-xs md:text-base">Подозреваемый замолчал.</p>
                                <button 
                                    onClick={endInterrogation}
                                    className="px-4 py-2 bg-red-900 hover:bg-red-800 text-white border border-red-700 uppercase tracking-widest text-xs md:text-sm whitespace-nowrap"
                                >
                                    Завершить
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );

      case GamePhase.FINAL_ACCUSATION:
        return (
             <div className="p-4 md:p-12 h-full flex flex-col items-center overflow-y-auto pb-24">
                <h1 className="text-2xl md:text-4xl text-red-500 font-bold mb-6 md:mb-8 uppercase tracking-widest border-b-2 border-red-900 pb-4 text-center">Предъявить обвинение</h1>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8 w-full max-w-5xl mb-8 md:mb-12">
                    {state.caseData?.suspects.map(suspect => (
                        <div 
                            key={suspect.id}
                            onClick={() => setState(prev => ({ ...prev, accusationSuspectId: suspect.id }))}
                            className={`flex gap-4 p-4 border-2 cursor-pointer transition-all bg-zinc-900 ${
                                state.accusationSuspectId === suspect.id 
                                ? 'border-red-500 shadow-[0_0_20px_rgba(220,38,38,0.3)]' 
                                : 'border-gray-700 hover:border-gray-500'
                            }`}
                        >
                            <SecureImage 
                                src={suspect.imageUrl || ''} 
                                alt={suspect.name}
                                seed={suspect.id}
                                className="w-20 h-28 md:w-24 md:h-32 object-cover"
                            />
                            <div>
                                <h3 className="text-lg md:text-xl font-bold text-white mb-2">{suspect.name}</h3>
                                <p className="text-xs md:text-sm text-gray-400 mb-2">{suspect.bio.substring(0, 80)}...</p>
                            </div>
                        </div>
                    ))}
                </div>

                {state.accusationSuspectId && (
                    <div className="w-full max-w-2xl animate-fade-in-up">
                        <label className="block text-gray-400 text-sm mb-2 uppercase font-bold">Укажите мотив</label>
                        <textarea 
                            className="w-full bg-zinc-800 border border-gray-600 p-4 text-white focus:outline-none focus:border-red-500 min-h-[100px] text-sm md:text-base"
                            placeholder="Почему они это сделали? Как улики указывают на них?"
                            value={state.accusationMotive}
                            onChange={(e) => setState(prev => ({ ...prev, accusationMotive: e.target.value }))}
                        />
                        <button 
                            onClick={submitAccusation}
                            disabled={!state.accusationMotive}
                            className="w-full mt-6 py-4 bg-red-700 hover:bg-red-600 text-white font-bold text-lg md:text-xl uppercase tracking-[0.2em] disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            Подтвердить обвинение
                        </button>
                    </div>
                )}
             </div>
        );

      case GamePhase.REVEAL:
        const accused = state.caseData?.suspects.find(s => s.id === state.accusationSuspectId);
        const correct = accused?.isKiller;
        
        return (
             <div className="p-4 md:p-12 h-full overflow-y-auto pb-24">
                <div className={`text-center mb-8 md:mb-12 p-6 md:p-8 rounded border ${correct ? 'border-green-800 bg-green-900/10' : 'border-red-800 bg-red-900/10'}`}>
                    <h1 className={`text-3xl md:text-5xl font-bold mb-4 ${correct ? 'text-green-500' : 'text-red-500'}`}>
                        {correct ? "ДЕЛО РАСКРЫТО" : "ДЕЛО ПРОВАЛЕНО"}
                    </h1>
                    <p className="text-lg md:text-xl text-gray-300">
                        {correct 
                         ? `Вы верно определили, что убийца — ${accused?.name}.` 
                         : `Вы обвинили ${accused?.name}, но этот человек невиновен.`}
                    </p>
                </div>

                <div className="max-w-3xl mx-auto">
                    <h2 className="text-xl md:text-2xl text-paper mb-4 border-b border-gray-700 pb-2">Истина</h2>
                    <div className="prose prose-invert prose-sm md:prose-lg mb-12 text-gray-300 leading-relaxed font-serif">
                        {state.caseData?.solution}
                    </div>
                    
                    <button 
                        onClick={() => window.location.reload()}
                        className="block w-full py-4 border border-gray-600 hover:bg-gray-800 text-gray-400 uppercase tracking-widest text-sm md:text-base"
                    >
                        В архив (Начать новое)
                    </button>
                </div>
             </div>
        );

      default:
        return <div>Ошибка: Неизвестная фаза</div>;
    }
  };

  // Specific Suspect Overlay
  const renderSuspectOverlay = () => {
    if (!selectedSuspect) return null;
    // Changed to fixed z-[100] to sit above sidebar
    return (
        <div className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4 md:p-8 backdrop-blur-sm" onClick={() => setSelectedSuspect(null)}>
            <div className="bg-paper text-ink p-6 md:p-8 max-w-lg w-full relative shadow-2xl rounded-sm max-h-[85vh] overflow-y-auto flex flex-col items-center text-center" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => setSelectedSuspect(null)} className="absolute top-2 right-4 text-2xl font-bold hover:text-red-600">&times;</button>
                
                <SecureImage 
                    src={selectedSuspect.imageUrl || "https://picsum.photos/200/300?grayscale"} 
                    alt={selectedSuspect.name} 
                    seed={selectedSuspect.id}
                    className="w-32 h-32 md:w-48 md:h-48 rounded-full border-4 border-gray-800 object-cover mb-4 shadow-lg"
                />
                
                <h2 className="text-2xl md:text-3xl font-serif font-bold mb-1">{selectedSuspect.name}</h2>
                <div className="text-xs md:text-sm uppercase tracking-widest text-gray-500 font-bold mb-6">{selectedSuspect.archetype}</div>
                
                <div className="text-left w-full space-y-3 font-serif text-gray-800 border-b border-gray-300 pb-4 mb-4">
                    <div className="grid grid-cols-2 gap-2 text-xs md:text-sm">
                         <div><span className="font-bold">Возраст:</span> {selectedSuspect.age}</div>
                         <div><span className="font-bold">Рост:</span> {selectedSuspect.height}</div>
                         <div><span className="font-bold">Вес:</span> {selectedSuspect.weight}</div>
                    </div>
                    <div>
                        <span className="font-bold text-xs md:text-sm">Приметы:</span> <span className="text-xs md:text-sm">{selectedSuspect.distinguishingFeatures}</span>
                    </div>
                </div>

                <div className="text-left w-full space-y-2 font-serif text-gray-800 mb-6">
                    <h4 className="font-bold uppercase text-xs tracking-wide">Биография</h4>
                    <p className="leading-relaxed text-xs md:text-sm">{selectedSuspect.bio}</p>
                </div>

                {selectedSuspect.fingerprintId && (
                    <div className="w-full bg-gray-100 p-4 border border-gray-300 rounded flex flex-col items-center">
                        <span className="text-xs uppercase font-bold text-gray-500 mb-2">Архивный отпечаток</span>
                        <Fingerprint id={selectedSuspect.fingerprintId} className="w-24 h-32 md:w-32 md:h-40 text-black opacity-80" onZoom={setZoomedImageUrl} />
                        <div className="text-xs text-gray-500 mt-2 italic flex items-center gap-1">
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" /></svg>
                            Нажмите для увеличения
                        </div>
                    </div>
                )}

                <div className="mt-8 pt-4 border-t border-gray-400 w-full flex justify-center">
                    <button 
                      onClick={() => {
                        addToNotebook(`Изучено досье: ${selectedSuspect.name}. ${selectedSuspect.bio}`);
                        setSelectedSuspect(null);
                      }}
                      className="text-sm font-bold uppercase text-ink hover:underline"
                    >
                      Записать в блокнот
                    </button>
                </div>
            </div>
        </div>
    );
  };
  
  const renderZoomOverlay = () => {
    if (!zoomedImageUrl) return null;
    // Increased to z-[150] to be above suspect overlay
    return (
      <div 
        className="fixed inset-0 z-[150] bg-black/90 flex items-center justify-center p-4 cursor-zoom-out"
        onClick={() => setZoomedImageUrl(null)}
      >
        <img 
          src={zoomedImageUrl} 
          alt="Zoomed" 
          className="max-w-full max-h-full object-contain shadow-2xl border border-gray-600"
        />
        <button className="absolute top-4 right-4 text-white text-4xl">&times;</button>
      </div>
    );
  };

  const renderHint = () => {
    if (!state.hint) return null;
    return (
      <div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-[70] max-w-md w-full px-4 animate-fade-in-down pointer-events-none">
        <div className="bg-zinc-800 border-l-4 border-amber-500 text-white p-4 shadow-2xl flex items-start gap-3 rounded pointer-events-auto">
          <div className="text-amber-500 text-xl">💡</div>
          <div>
            <h4 className="font-bold uppercase text-xs text-amber-500 mb-1">Подсказка партнера</h4>
            <Typewriter text={state.hint} speed={10} />
          </div>
          <button 
            onClick={() => setState(prev => ({ ...prev, hint: null }))}
            className="text-gray-500 hover:text-white"
          >
            &times;
          </button>
        </div>
      </div>
    );
  };

  const renderDetailOverlay = () => {
    if (!selectedClue) return null;
    const isUnlocked = !selectedClue.isLocked || state.unlockedClues.includes(selectedClue.id);

    // Changed to fixed z-[100] to sit above sidebar
    return (
      <div className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4 md:p-8 backdrop-blur-sm" onClick={() => setSelectedClue(null)}>
        <div 
          className="bg-paper text-ink p-6 md:p-8 max-w-2xl w-full relative shadow-2xl rounded-sm max-h-[85vh] overflow-y-auto flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <button onClick={() => setSelectedClue(null)} className="absolute top-2 right-4 text-2xl font-bold hover:text-red-600">&times;</button>
          
          <div className="border-b border-gray-300 pb-4 mb-4">
            <div className="flex justify-between items-start mb-2">
               <div>
                  <h2 className="text-2xl md:text-3xl font-serif font-bold">{isUnlocked ? selectedClue.name : selectedClue.obfuscatedName}</h2>
                  <span className="text-xs uppercase tracking-widest text-gray-500 font-bold">{selectedClue.type}</span>
               </div>
               {selectedClue.isLocked && (
                   <div className={`px-3 py-1 text-xs font-bold uppercase rounded border ${isUnlocked ? 'border-green-600 text-green-700 bg-green-100' : 'border-red-600 text-red-700 bg-red-100'}`}>
                       {isUnlocked ? 'Открыто' : 'Заблокировано'}
                   </div>
               )}
            </div>
            <p className="text-sm md:text-base italic text-gray-600">"{selectedClue.description}"</p>
          </div>

          <div className="flex-1 space-y-6">
             {/* Content Area */}
             {!isUnlocked ? (
                 <div className="bg-zinc-200 p-6 rounded inner-shadow flex flex-col items-center justify-center text-center space-y-4 border border-gray-400">
                     <div className="text-4xl">🔒</div>
                     <p className="text-sm font-bold text-gray-700 uppercase">Требуется пароль доступа</p>
                     
                     <div className="w-full max-w-xs">
                        <input 
                            type="text" 
                            value={unlockPasswordInput}
                            onChange={(e) => setUnlockPasswordInput(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && attemptUnlock()}
                            className="w-full p-2 border border-gray-400 bg-white text-center font-mono uppercase tracking-widest mb-2 focus:outline-none focus:border-red-500"
                            placeholder="ВВЕДИТЕ КОД"
                            autoFocus
                        />
                        {unlockError && <p className="text-red-600 text-xs font-bold animate-shake mb-2">НЕВЕРНЫЙ КОД ДОСТУПА</p>}
                        
                        <button 
                            onClick={attemptUnlock}
                            className="w-full py-2 bg-gray-800 text-white font-bold uppercase text-xs tracking-widest hover:bg-gray-700"
                        >
                            Разблокировать
                        </button>
                     </div>

                     {selectedClue.passwordHint && (
                         <div className="mt-4">
                             {!showLockedHint ? (
                                 <button onClick={() => setShowLockedHint(true)} className="text-xs text-blue-600 hover:underline">Нужна подсказка?</button>
                             ) : (
                                 <p className="text-xs text-blue-800 bg-blue-100 p-2 rounded">Подсказка: {selectedClue.passwordHint}</p>
                             )}
                         </div>
                     )}
                 </div>
             ) : (
                 <div className="space-y-4 animate-fade-in">
                     {/* Text Content */}
                     {selectedClue.content && (
                         <div className="bg-white p-4 md:p-6 border border-gray-300 shadow-sm font-serif leading-relaxed whitespace-pre-wrap relative">
                             {/* Paper texture overlay could go here */}
                             <div className="absolute top-0 right-0 p-2 opacity-10 pointer-events-none text-6xl font-serif">❝</div>
                             {selectedClue.content}
                         </div>
                     )}

                     {/* Visual Content */}
                     {selectedClue.type === ClueType.FINGERPRINT && selectedClue.fingerprintId && (
                         <div className="flex flex-col items-center bg-gray-100 p-4 border border-gray-300">
                             <Fingerprint id={selectedClue.fingerprintId} className="w-48 h-64 text-black opacity-80" onZoom={setZoomedImageUrl} />
                             <p className="text-xs text-gray-500 mt-2">Отпечаток пальца, снятый с объекта.</p>
                         </div>
                     )}

                     {selectedClue.imageUrl && (
                         <div className="flex justify-center">
                             <img 
                                src={selectedClue.imageUrl} 
                                alt={selectedClue.name} 
                                className="max-w-full h-auto max-h-64 object-contain border border-gray-300 p-1 shadow-sm cursor-zoom-in"
                                onClick={() => setZoomedImageUrl(selectedClue.imageUrl || null)}
                             />
                         </div>
                     )}
                 </div>
             )}
          </div>
          
          <div className="mt-6 pt-4 border-t border-gray-300 flex justify-between items-center text-xs text-gray-500">
              <span>ID улики: {selectedClue.id}</span>
              {isUnlocked && (
                  <button 
                    onClick={() => {
                        addToNotebook(`Изучена улика: ${selectedClue.name}. ${selectedClue.content}`);
                        setSelectedClue(null);
                    }}
                    className="font-bold uppercase text-ink hover:underline"
                  >
                    Записать в блокнот
                  </button>
              )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <Layout 
        sidebar={renderSidebar()} 
        sidebarWidth={sidebarWidth} 
        setSidebarWidth={setSidebarWidth}
        isMobileSidebarOpen={isMobileSidebarOpen}
        onMobileSidebarToggle={setIsMobileSidebarOpen}
    >
      {renderZoomOverlay()}
      {renderHint()}
      {renderDetailOverlay()}
      {renderSuspectOverlay()}
      {renderContent()}
    </Layout>
  );
};

export default App;