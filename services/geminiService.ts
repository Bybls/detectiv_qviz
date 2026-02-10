import { CaseData, ClueType, Suspect, GameState, Clue } from '../types';

// Hardcoded keys from instructions to ensure they work regardless of environment config
const DEFAULT_IMAGE_KEY = "sk_IwYxDdQZgs6vTOm4PAPTrDBMRwWaT8Op";
const DEFAULT_TEXT_KEY = "sk_ZDiEAEZKYkiRpn7q4gVT1HdWiab8z9tX";

const IMAGE_API_KEY = process.env.POLLINATIONS_KEY || DEFAULT_IMAGE_KEY;
const TEXT_API_KEY = process.env.POLLINATIONS_KEY2 || DEFAULT_TEXT_KEY;

// --- RANDOM GENERATORS FOR VARIETY (TRUE CRIME STYLE) ---

const SETTINGS = [
    // Urban / Gritty
    "Дешевый придорожный мотель на окраине города",
    "Типовая квартира в панельном доме («хрущевке») с тонкими стенами",
    "Заброшенная стройка в спальном районе",
    "Парковка крупного торгового центра ночью",
    "Грязный переулок за популярным ночным баром",
    "Гаражный кооператив на окраине промзоны",
    "Подсобное помещение круглосуточного супермаркета",
    "Вагон метро в тупике депо",
    "Общественный туалет в городском парке",
    "Старая котельная в подвале жилого дома",
    
    // Wealthy / Private
    "Частный загородный дом (коттедж) за высоким забором",
    "Элитный пентхаус со следами бурной вечеринки",
    "Каюта частной яхты, пришвартованной в порту",
    "Номер люкс в историческом отеле",
    "Закрытый VIP-клуб для «своих»",
    "Офис генерального директора после рабочего дня",
    
    // Remote / Isolated
    "Лесополоса вдоль федеральной трассы",
    "Съемная квартира-студия, которую использовали для тайных встреч",
    "Охотничий домик в зимнем лесу",
    "Заброшенный детский лагерь"
];

const VICTIM_TYPES = [
    "Студентка, которая вела двойную жизнь (эскорт/вебкам)",
    "Владелец малого бизнеса, погрязший в кредитах и долгах",
    "Местный криминальный авторитет средней руки",
    "Одинокий пенсионер, хранивший дома «гробовые» деньги",
    "Бывшая жена влиятельного чиновника, угрожавшая шантажом",
    "Частный таксист, оказавшийся не в том месте",
    "Молодой наркодилер, пытавшийся выйти из игры",
    "Строгая школьная учительница со скелетами в шкафу",
    "Азартный игрок, проигравший чужие деньги",
    "Частный детектив, который подобрался слишком близко к правде",
    "Медсестра ночной смены, знавшая лишнее о пациентах",
    "Адвокат по разводам с множеством врагов",
    "Инстаграм-блогер, чья жизнь была фальшивкой",
    "Сотрудник архива, нашедший компрометирующие документы"
];

const MURDER_STYLES = [
    // Violence
    "Бытовая ссора, вышедшая из-под контроля (удар тяжелым предметом)",
    "Выстрел из незарегистрированного оружия в упор (казнь)",
    "Множественные ножевые ранения в порыве ярости (overkill)",
    "Удушение удавкой или проводом (тихое убийство)",
    "Жестокое избиение, повлекшее смерть",

    // Staged / Accidents
    "Заказное убийство, грубо замаскированное под ограбление",
    "Наезд автомобиля с последующим сокрытием тела",
    "Инсценировка суицида (повешение или вскрытие вен)",
    "Падение с высоты (толчок с балкона или крыши)",
    "Утопление в собственной ванне (следы борьбы отсутствуют)",

    // Poisons / Traps
    "Передозировка наркотиков (принудительная инъекция)",
    "Отравление бытовой химией или антифризом (подмешано в еду)",
    "Отравление редким медицинским препаратом (остановка сердца)",
    "Саботаж автомобиля (обрезанные тормозные шланги)",
    "Утечка газа, подстроенная как неисправность плиты (ловушка)",
    "Смертельный удар током (неисправный электроприбор в воде)"
];

// --- HISTORY LOG LOGIC ---

const HISTORY_KEY = 'noir_detective_case_log';

function getPastCases(): string[] {
    try {
        const stored = localStorage.getItem(HISTORY_KEY);
        return stored ? JSON.parse(stored) : [];
    } catch {
        return [];
    }
}

function saveCaseToHistory(title: string, summary: string) {
    try {
        let history = getPastCases();
        const entry = `${title}: ${summary}`;
        history.push(entry);
        if (history.length > 5) history = history.slice(-5);
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (e) {
        console.warn("Could not save history", e);
    }
}

function getRandomElement<T>(arr: T[]): T {
    return arr[Math.floor(Math.random() * arr.length)];
}

// --- API HELPERS ---

function cleanJson(text: string): string {
  if (!text) return "{}";
  
  // 1. Remove markdown formatting
  let cleaned = text.replace(/```json/gi, '').replace(/```/g, '');
  
  // 2. Find the absolute first '{' and last '}' to strip external chatter
  const firstOpen = cleaned.indexOf('{');
  const lastClose = cleaned.lastIndexOf('}');
  
  if (firstOpen !== -1 && lastClose !== -1 && lastClose > firstOpen) {
      cleaned = cleaned.substring(firstOpen, lastClose + 1);
  }
  
  return cleaned.trim();
}

/**
 * Recursively searches for an object that looks like CaseData (has suspects and clues arrays).
 * This fixes issues where the model wraps the response in { "case": ... } or { "response": ... }
 */
function findValidCaseData(obj: any): any {
    if (!obj || typeof obj !== 'object') return null;
    
    // Check if this object is the case data (has required arrays)
    if (Array.isArray(obj.suspects) && Array.isArray(obj.clues)) {
        return obj;
    }

    // Check immediate children values (1 level deep)
    for (const val of Object.values(obj)) {
        if (val && typeof val === 'object' && !Array.isArray(val)) {
            // Recursive check
             if (Array.isArray((val as any).suspects) && Array.isArray((val as any).clues)) {
                 return val;
             }
        }
    }
    return null;
}

/**
 * Helper to call Pollinations Text API using GET request structure
 * Structure: https://gen.pollinations.ai/text/{PROMPT}?model=gemini-fast&key={KEY}&system={SYSTEM}&json={BOOL}&temperature=0.7&private=true
 */
async function fetchPollinationsText(
    systemPrompt: string, 
    userPrompt: string, 
    seed?: number, 
    jsonMode: boolean = false,
    model: string = 'gemini-fast'
): Promise<string> {
    try {
        const params = new URLSearchParams();
        params.append('model', model);
        params.append('key', TEXT_API_KEY); // Use guaranteed key
        params.append('system', systemPrompt);
        params.append('json', jsonMode.toString());
        params.append('temperature', '0.7');
        params.append('private', 'true');
        
        if (seed !== undefined) {
            params.append('seed', seed.toString());
        }

        // Construct URL with encoded prompt path and query params
        const url = `https://gen.pollinations.ai/text/${encodeURIComponent(userPrompt)}?${params.toString()}`;

        // Mask key for logging
        const logUrl = url.replace(TEXT_API_KEY, "MASKED_KEY");
        console.log(`[API] Requesting Text (GET): ${logUrl}`);

        const response = await fetch(url, {
            method: 'GET',
        });

        if (!response.ok) {
            throw new Error(`Pollinations API Error: ${response.status} ${response.statusText}`);
        }

        const text = await response.text();
        console.log(`[API] Response Length: ${text.length} chars`);
        return text;
    } catch (error) {
        console.error("Text Gen Error:", error);
        throw error;
    }
}

// --- FALLBACK CASE (If API fails) ---
const FALLBACK_CASE: CaseData = {
    title: "Дело о пропавшем коде (Оффлайн режим)",
    crimeDetails: "В связи с проблемами связи с сервером ИИ, загружено резервное дело. Тело найдено в серверной. Жертва сжимала в руке флешку.",
    solution: "Это сделал Системный Администратор, потому что жертва пролила кофе на сервер.",
    suspects: [
        { id: "s1", "name": "Иван Системный", "archetype": "Нервный Админ", "bio": "Любит тишину и порядок.", "age": 30, "height": "180см", "weight": "75кг", "distinguishingFeatures": "Очки, пятно от кофе", "fingerprintId": 1, "isKiller": true, "interrogatedRounds": [] },
        { id: "s2", "name": "Анна HR", "archetype": "Строгая Леди", "bio": "Следит за дисциплиной.", "age": 35, "height": "170см", "weight": "60кг", "distinguishingFeatures": "Красная папка", "fingerprintId": 2, "isKiller": false, "interrogatedRounds": [] },
        { id: "s3", "name": "Петр Менеджер", "archetype": "Болтун", "bio": "Всегда на телефоне.", "age": 28, "height": "175см", "weight": "80кг", "distinguishingFeatures": "Дорогой костюм", "fingerprintId": 3, "isKiller": false, "interrogatedRounds": [] },
        { id: "s4", "name": "Ольга Уборщица", "archetype": "Невидимка", "bio": "Видит все, молчит всегда.", "age": 50, "height": "165см", "weight": "70кг", "distinguishingFeatures": "Синий халат", "fingerprintId": 4, "isKiller": false, "interrogatedRounds": [] }
    ],
    clues: [
        { id: "c1", "name": "Разбитая кружка", "obfuscatedName": "Осколки керамики", "description": "На полу валяются осколки с логотипом Java.", "content": "На ручке отпечаток.", "type": ClueType.PHYSICAL, "round": 1, "isRedHerring": false, "fingerprintId": 1 },
        { id: "c2", "name": "Записка", "obfuscatedName": "Скомканная бумага", "description": "Лежала в урне.", "content": "Код от сейфа: 1234", "type": ClueType.DOCUMENT, "round": 1, "isRedHerring": false },
        { id: "c3", "name": "Сейф", "obfuscatedName": "Металлический ящик", "description": "Требует код.", "content": "Внутри признание!", "type": ClueType.LOCKED, "round": 1, "isRedHerring": false, "isLocked": true, "password": "1234", "passwordHint": "Ищи в урне" }
    ]
};

/**
 * Generates the entire case structure.
 */
export const generateCase = async (): Promise<CaseData> => {
  const seed = Math.floor(Date.now() / 1000);

  // 1. Select Random Scenarios
  const setting = getRandomElement(SETTINGS);
  const victim = getRandomElement(VICTIM_TYPES);
  const method = getRandomElement(MURDER_STYLES);
  
  const pastCases = getPastCases();
  const historyInstruction = pastCases.length > 0 
    ? `Avoid repeating: ${JSON.stringify(pastCases).substring(0, 100)}.`
    : "";

  // COMPACT & STRICT SYSTEM PROMPT
  const systemPrompt = `Role: True Crime Game Master. Language: Russian.
Genre: Realistic True Crime, Gritty Thriller.
Avoid: Cyberpunk, Sci-Fi, Fantasy, Western, Comedy.
Task: Create a murder mystery JSON.
Setting: ${setting}. Victim: ${victim}. Method: ${method}.
${historyInstruction}

Rules:
1. Valid JSON only. NO comments. NO markdown.
2. Escape all internal quotes (e.g. \\").
3. Generate 4 Suspects (ids s1-s4). One killer.
4. Generate 15 Clues (ids c1-c15). 3 per round (rounds 1-5).
5. Clue types: DOCUMENT, PHYSICAL, AUDIO, LOCKED, FINGERPRINT.

Structure:
{
  "title": "Case Title",
  "crimeDetails": "Briefing",
  "solution": "Full solution",
  "suspects": [
     { "id": "s1", "name": "Str", "archetype": "Str", "bio": "Str", "age": 30, "height": "Str", "weight": "Str", "distinguishingFeatures": "Str", "fingerprintId": 1, "isKiller": false, "interrogatedRounds": [] }
  ],
  "clues": [
     { "id": "c1", "name": "Str", "obfuscatedName": "Str", "description": "Str", "content": "Str", "type": "PHYSICAL", "round": 1, "isRedHerring": false, "isLocked": false, "relatedSuspectId": "s1" }
  ]
}`;

  // Retry logic
  for (let attempt = 0; attempt < 2; attempt++) {
      try {
        console.log(`Generating case... Attempt ${attempt + 1}`);

        // Use gemini-fast for text generation
        const rawText = await fetchPollinationsText(systemPrompt, `Generate JSON case seed ${seed + attempt}`, seed + attempt, true, 'gemini-fast');
        
        console.log("--- RAW RESPONSE ---");
        console.log(rawText.substring(0, 500) + "..."); // Log start of response
        
        // Try parsing
        const cleaned = cleanJson(rawText);
        let parsed: any;
        try {
             parsed = JSON.parse(cleaned);
        } catch (e) {
            console.error("JSON Parse Error on attempt " + attempt, e);
            console.log("Failed JSON content:", cleaned); // Log full failed content for debugging
            continue; // Try next attempt
        }

        // --- Deep search for valid structure ---
        const validData = findValidCaseData(parsed);
        if (validData) {
            parsed = validData;
        }

        // Validation: Check if critical fields exist
        if (!parsed.suspects || !parsed.clues || !Array.isArray(parsed.suspects)) {
            console.warn("Invalid structure detected in response:", Object.keys(parsed));
            throw new Error("Invalid structure: missing suspects or clues");
        }

        // Ensure we have at least some suspects if model hallucinated structure
        if (parsed.suspects.length === 0) throw new Error("No suspects returned");

        const data: CaseData = {
            title: parsed.title || "Неизвестное дело",
            crimeDetails: parsed.crimeDetails || "Детали отсутствуют.",
            solution: parsed.solution || "Решение отсутствует.",
            suspects: parsed.suspects,
            clues: parsed.clues
        };

        saveCaseToHistory(data.title, data.crimeDetails.substring(0, 100) + "...");

        // --- POST-PROCESSING LOGIC (Deus Ex Machina fix) ---

        // 1. Init Suspects & Assign Unique Fingerprints
        // Shuffle ids 1-8 to ensure uniqueness
        const availableFingerprintIds = [1, 2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5);
        
        data.suspects = data.suspects.map((s, index) => ({ 
            ...s, 
            interrogatedRounds: [],
            // Ensure unique fingerprint per suspect from available assets
            fingerprintId: availableFingerprintIds[index % availableFingerprintIds.length]
        }));

        // 2. Fix Clues & Fingerprints
        data.clues = data.clues.map(c => {
            // Fix types strictly
            const validTypes = [ClueType.DOCUMENT, ClueType.PHYSICAL, ClueType.AUDIO, ClueType.LOCKED, ClueType.FINGERPRINT];
            if (!validTypes.includes(c.type)) c.type = ClueType.PHYSICAL;

            if (c.type === ClueType.FINGERPRINT) {
                // First, determine logic linking
                let fingerprintId = 8; // Default fallback
                
                // Try to link to a suspect if relatedSuspectId is present
                if (c.relatedSuspectId) {
                    const matchedSuspect = data.suspects.find(s => s.id === c.relatedSuspectId);
                    if (matchedSuspect && matchedSuspect.fingerprintId) {
                        fingerprintId = matchedSuspect.fingerprintId;
                    }
                } else {
                    // Fallback: match by name before we obscure it
                    const matchedSuspect = data.suspects.find(s => {
                        const parts = s.name.split(' ').filter(p => p.length > 2);
                        return parts.some(p => c.content.includes(p) || c.description.includes(p));
                    });
                    if (matchedSuspect && matchedSuspect.fingerprintId) {
                        fingerprintId = matchedSuspect.fingerprintId;
                    }
                }

                // ANONYMIZE: Overwrite the model's text so it doesn't spoil the owner
                // IMPORTANT: Enhance description to include context if it's missing or keep original to preserve location.
                const originalDesc = c.description;
                const enhancedDesc = originalDesc.includes("отпечаток") 
                    ? originalDesc 
                    : `${originalDesc} Вы замечаете отчетливый отпечаток пальца.`;

                return { 
                    ...c, 
                    fingerprintId: fingerprintId,
                    name: "Неизвестный отпечаток",
                    // Use model's obfuscated name or fallback
                    obfuscatedName: c.obfuscatedName || "Подозрительный след",
                    description: enhancedDesc + " Требуется визуальное сравнение с базой данных.",
                    content: "Узор папиллярных линий отчетливо виден. Необходимо сверить с дактилокартами в досье."
                };
            }
            return c;
        });

        // 3. FIX LOCKED CLUES (Indirect Puzzles)
        const lockedClues = data.clues.filter(c => c.isLocked);
        
        lockedClues.forEach(lockedClue => {
            // Define varied puzzle strategies
            const puzzleStrategies = [
                {
                    // Strategy: Important Year
                    // Code: A year between 1970 and 2023
                    generate: () => ({
                        code: (1970 + Math.floor(Math.random() * 53)).toString(),
                        hintNote: (code: string) => `\n\n[Пометка на полях]: "День, когда все изменилось: 12.05.${code}".`,
                        hintText: "Год важного события из документов."
                    })
                },
                {
                    // Strategy: Partial Phone Number
                    // Code: 4 digits
                    generate: () => ({
                        code: Math.floor(1000 + Math.random() * 8999).toString(),
                        hintNote: (code: string) => `\n\n[Визитка]: "Адвокат С.Г. Тел: 555-${code}".`,
                        hintText: "Последние 4 цифры телефонного номера."
                    })
                },
                {
                    // Strategy: Price
                    // Code: 4 digits
                    generate: () => ({
                        code: Math.floor(1000 + Math.random() * 8999).toString(),
                        hintNote: (code: string) => `\n\n[Чек из магазина]: ИТОГО К ОПЛАТЕ: ${code} руб.`,
                        hintText: "Сумма в найденном кассовом чеке."
                    })
                },
                {
                    // Strategy: Reverse
                    // Code: 4 digits
                    generate: () => {
                        const raw = Math.floor(1000 + Math.random() * 8999).toString();
                        const reversed = raw.split('').reverse().join('');
                        return {
                            code: raw,
                            hintNote: (code: string) => `\n\n[Странная запись]: "${reversed}" (подчеркнуто: "читать наоборот").`,
                            hintText: "Число, записанное задом наперед."
                        };
                    }
                }
            ];

            const strategy = getRandomElement(puzzleStrategies).generate();
            
            lockedClue.password = strategy.code;
            lockedClue.passwordHint = strategy.hintText;

            // Find a place to hide the code (Document not locked, earlier or same round)
            const potentialHidingPlaces = data.clues.filter(c => 
                c.type === ClueType.DOCUMENT && 
                !c.isLocked && 
                c.id !== lockedClue.id &&
                c.round <= lockedClue.round
            );

            if (potentialHidingPlaces.length > 0) {
                const hidingPlace = getRandomElement(potentialHidingPlaces);
                hidingPlace.content += strategy.hintNote(strategy.code);
                hidingPlace.description += " (Есть рукописные пометки)";
            } else {
                // Fallback: Give it to a suspect's BIO if no clues available
                let targetSuspect = data.suspects.find(s => s.id === lockedClue.relatedSuspectId) || getRandomElement(data.suspects);
                if (targetSuspect) {
                    // Adapt the hint to a bio format slightly if needed, or just append
                    targetSuspect.bio += ` [Изъято при обыске]: Клочок бумаги с надписью "${strategy.code}".`;
                }
            }
        });

        return data;

      } catch (error) {
        console.error(`Attempt ${attempt + 1} failed:`, error);
        if (attempt === 1) {
             console.warn("Returning Fallback Case due to API failure.");
             // Return fallback case if all retries fail
             return FALLBACK_CASE;
        }
      }
  }
  
  return FALLBACK_CASE;
};

/**
 * Generates a hint based on game state.
 */
export const getGameHint = async (state: GameState): Promise<string> => {
  if (!state.caseData) return "Данные дела отсутствуют.";

  const prompt = `
    Context: Round ${state.currentRound}. Inventory: ${state.inventory.map(id => state.caseData!.clues.find(c => c.id === id)?.name).join(', ')}.
    Provide a short, helpful hint for the detective in RUSSIAN. Max 2 sentences.
    Focus on connecting current evidence or suggesting who to talk to.
  `;

  try {
      const text = await fetchPollinationsText(
          "You are a helpful detective partner.",
          prompt,
          undefined,
          false,
          'gemini-fast'
      );
      return text || "Нет подсказок.";
  } catch (e) {
      console.warn("Hint generation failed", e);
      return "Связь с партнером потеряна.";
  }
};

/**
 * Chat with a suspect.
 * Enhanced to include inventory awareness and mood tracking.
 */
export const chatWithSuspect = async (
  suspect: Suspect, 
  history: {role: 'user'|'model', text: string}[], 
  lastMessage: string,
  inventoryClues: Clue[] = [] // New parameter
): Promise<string> => {
  
  // Format inventory for the prompt
  const inventoryText = inventoryClues.length > 0 
    ? inventoryClues.map(c => `- ${c.name}: ${c.description} (Content: ${c.content})`).join('\n')
    : "No physical evidence found yet.";

  const systemInstruction = `
    You are acting as ${suspect.name}.
    Bio: ${suspect.bio}.
    Archetype: ${suspect.archetype}.
    Role: ${suspect.isKiller ? "KILLER" : "INNOCENT"}.
    
    DETECTIVE'S EVIDENCE (They know this):
    ${inventoryText}
    
    LANGUAGE: RUSSIAN.
    
    Rules:
    1. Speak naturally, like a real person.
    2. NEVER confess directly to the murder.
    3. If the detective presents evidence (marked with *Показывает...*), react specifically to it.
       - If you are innocent: Explain it away or be confused.
       - If you are the killer AND the evidence is damning: Get nervous, angry, or lie badly.
    4. Keep answers concise.
    5. Describe physical actions in *asterisks*.
    
    CRITICAL OUTPUT FORMAT:
    Start your response with a mood tag in brackets: [MOOD: State].
    States: Спокоен (Calm), Нервничает (Nervous), Злится (Angry), Испуган (Scared), Уверен (Confident), Грустит (Sad).
    Example: "[MOOD: Нервничает] Я... я не знаю, что это."
  `;

  let conversation = history.map(h => `${h.role === 'user' ? 'Detective' : suspect.name}: ${h.text}`).join('\n');
  conversation += `\nDetective: ${lastMessage}\n${suspect.name}:`;

  try {
      const response = await fetchPollinationsText(
          systemInstruction,
          conversation,
          undefined,
          false,
          'gemini-fast'
      );
      return response || "[MOOD: Спокоен] ...";
  } catch (e) {
      console.error("Chat error", e);
      return "(Подозреваемый молчит...)";
  }
};

/**
 * Generates a portrait for a suspect using Pollinations.ai via API (URL construction).
 */
export const generateSuspectImage = async (suspect: Suspect): Promise<string> => {
  try {
    // Translate details to English keywords using Pollinations Text
    const translationPrompt = `Convert ONLY the following details to English visual keywords (adjectives/nouns, comma separated). DO NOT write introductory text.
    Details: ${suspect.name}, ${suspect.age} years, ${suspect.archetype}, ${suspect.distinguishingFeatures}`;
    
    let englishKeywords = "mystery person, noir style";
    try {
        const englishKeywordsRaw = await fetchPollinationsText("You are a translator.", translationPrompt, undefined, false, 'gemini-fast');
        if (englishKeywordsRaw) {
            englishKeywords = englishKeywordsRaw.replace(/[^a-zA-Z0-9, ]/g, "").trim();
        }
    } catch (e) {
        console.warn("Keyword translation failed, using default.");
    }

    const seed = Math.floor(Math.random() * 100000);
    // Modified prompt for noir colored drawing style
    const finalPrompt = `colored noir illustration, artistic drawing of ${englishKeywords}, dramatic shadows, cinematic lighting, graphic novel style, highly detailed, dark atmosphere`;
    
    const params = new URLSearchParams();
    params.append('model', 'imagen-4');
    params.append('seed', seed.toString());
    params.append('nologo', 'true');
    params.append('width', '768');
    params.append('height', '1024');
    
    // EXPLICIT KEY PASSING: Use IMAGE_API_KEY
    params.append('key', IMAGE_API_KEY);
    
    const url = `https://gen.pollinations.ai/image/${encodeURIComponent(finalPrompt)}?${params.toString()}`;
    console.log("Generated Suspect Image URL:", url);
    return url;

  } catch (e) {
    console.error("Image gen failed", e);
    const fallbackSeed = Math.floor(Math.random() * 1000);
    const params = new URLSearchParams();
    params.append('model', 'imagen-4');
    params.append('nologo', 'true');
    params.append('seed', fallbackSeed.toString());
    params.append('key', IMAGE_API_KEY);

    const fallbackUrl = `https://gen.pollinations.ai/image/sketch%20mystery%20person?${params.toString()}`;
    return fallbackUrl;
  }
};

export const transcribeAudio = async (audioBlob: Blob): Promise<string> => {
    return "";
};
export const transcribeAudioBrowser = transcribeAudio;