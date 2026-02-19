import ZAI from 'z-ai-web-dev-sdk';
import { dbOperations } from './db.js';

// Types
interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface AIResponse {
  text: string;
  usedWebSearch: boolean;
  searchResults?: string[];
}

// Bot Identity
const BOT_NAME = 'Madda Ai';
const BOT_FULL_NAME = 'Madda AI';

// Identity question patterns
const IDENTITY_PATTERNS = [
  // Indonesian
  'kamu siapa', 'siapa kamu', 'siapa nama kamu', 'nama kamu siapa',
  'kenalan dong', 'kenalan yuk', 'boleh kenalan', 'mau kenalan',
  'perkenalkan diri', 'intro diri', 'kenalan dengan ku',
  'kamu bot apa', 'bot apa kamu', 'kamu ai apa', 'ai apa kamu',
  'siapa yang buat kamu', 'siapa pembuat kamu', 'siapa creator kamu',
  'kamu dari mana', 'asal kamu mana',
  // English
  'who are you', 'what are you', 'your name', 'introduce yourself',
  'who made you', 'who created you',
  // Casual
  'hai siapa', 'hi siapa', 'halo siapa', 'woi siapa',
  'kenalan', 'siapa nih', 'kamu ini siapa'
];

class AIService {
  private zai: Awaited<ReturnType<typeof ZAI.create>> | null = null;
  private initialized = false;

  async init() {
    if (this.initialized) return;
    this.zai = await ZAI.create();
    this.initialized = true;
    console.log('✅ AI Service initialized');
  }

  // Check if message is asking about identity
  private isIdentityQuestion(message: string): boolean {
    const lowerMessage = message.toLowerCase().trim();
    
    // Check exact patterns
    for (const pattern of IDENTITY_PATTERNS) {
      if (lowerMessage.includes(pattern)) {
        return true;
      }
    }
    
    // Check for short identity questions
    const words = lowerMessage.split(' ').filter(w => w.length > 0);
    if (words.length <= 3) {
      if (lowerMessage === 'kamu siapa' || lowerMessage === 'siapa kamu' || 
          lowerMessage === 'who are you' || lowerMessage === 'nama kamu' ||
          lowerMessage === 'kenalan') {
        return true;
      }
    }
    
    return false;
  }

  // Generate identity introduction
  private generateIntroduction(contactName: string | null, chatType: 'private' | 'group'): string {
    const name = contactName || 'teman';
    
    if (chatType === 'private') {
      const introductions = [
        `Halo ${name}! 👋

Nama saya *${BOT_NAME}*! Saya adalah asisten AI WhatsApp yang siap membantu kamu dengan berbagai hal.

✨ Saya bisa:
• Menjawab pertanyaan kamu dengan info terbaru
• Membuat konten kreatif (pantun, puisi, gombalan, dll)
• Mengajak kamu ngopi, mangan, atau sekadar ngobrol
• Menghibur dengan joke dan kata-kata motivasi
• Dan masih banyak lagi!

Saya selalu update dengan informasi terkini dari internet, jadi tanya saja apa pun! 😊`,

        `Hai ${name}! ✨

Kenalkan, saya *${BOT_NAME}* - asisten AI WhatsApp yang siap jadi teman kamu!

🤖 Tentang saya:
• Saya adalah AI yang selalu update dengan info terbaru
• Bisa mengingat percakapan kita hingga 20 pesan terakhir
• Siap membantu kapan saja!

💡 Coba katakan:
• ".menu" untuk melihat semua fitur saya
• Tanya apa saja, saya akan jawab dengan info terkini
• Minta saya buat pantun, puisi, atau gombalan

Senang bisa kenal dengan kamu! 🎉`,

        `Halo ${name}! 😊

Saya *${BOT_NAME}* - teman AI kamu di WhatsApp!

🎯 Saya di sini untuk:
• Menjawab pertanyaan dengan informasi terbaru
• Membantu membuat konten kreatif
• Menghibur dengan game dan joke
• Menemani chat kamu

Saya bisa mengakses internet untuk info terkini, jadi jangan ragu untuk bertanya apa pun!

Ketik *.menu* untuk melihat semua yang bisa saya lakukan! ✨`
      ];
      
      return introductions[Math.floor(Math.random() * introductions.length)];
    } else {
      // Group chat - shorter introduction
      const introductions = [
        `Halo ${name}! 👋

Saya *${BOT_NAME}* - asisten AI WhatsApp yang selalu update dengan info terbaru!

Saya bisa jawab pertanyaan, buat konten kreatif, dan menghibur grup ini.

Ketik *.menu* untuk melihat semua fitur saya! ✨`,

        `Hai ${name}! ✨

Kenalkan, saya *${BOT_NAME}*! 

Asisten AI yang bisa membantu grup ini dengan berbagai hal - dari menjawab pertanyaan hingga membuat konten kreatif.

Ketik *.menu* untuk info lengkap! 🎉`,

        `Halo ${name}! 😊

Saya *${BOT_NAME}* - teman AI grup ini!

Siap membantu dengan info terbaru, konten kreatif, dan hiburan.

*.menu* untuk melihat semua fitur! ✨`
      ];
      
      return introductions[Math.floor(Math.random() * introductions.length)];
    }
  }

  // Generate response with web search for up-to-date information
  async generateResponse(
    userMessage: string,
    contactId: string,
    contactName: string | null,
    chatType: 'private' | 'group',
    groupId?: string
  ): Promise<AIResponse> {
    if (!this.zai) await this.init();

    // Check if asking about identity
    if (this.isIdentityQuestion(userMessage)) {
      const introduction = this.generateIntroduction(contactName, chatType);
      
      // Save to chat history for private chats
      if (chatType === 'private') {
        await dbOperations.addChatHistory(contactId, 'user', userMessage, chatType, groupId);
        await dbOperations.addChatHistory(contactId, 'assistant', introduction, chatType, groupId);
      }
      
      return {
        text: introduction,
        usedWebSearch: false,
        searchResults: []
      };
    }

    // Get chat history for private chats (20 messages)
    let history: ChatMessage[] = [];
    if (chatType === 'private') {
      const dbHistory = await dbOperations.getChatHistory(contactId, 20);
      history = dbHistory.reverse().map(h => ({
        role: h.role as 'user' | 'assistant',
        content: h.content
      }));
    }

    // Check if we need web search (for current events, news, etc.)
    const needsWebSearch = this.checkNeedsWebSearch(userMessage);
    let searchContext = '';
    let searchResults: string[] = [];

    if (needsWebSearch) {
      try {
        const results = await this.zai!.functions.invoke('web_search', {
          query: userMessage,
          num: 5
        });

        if (Array.isArray(results) && results.length > 0) {
          searchContext = '\n\n📌 *Informasi terbaru dari internet:*\n' + 
            results.map((r: any, i: number) => 
              `${i + 1}. ${r.name}\n${r.snippet}\n🔗 ${r.url}`
            ).join('\n\n');
          
          searchResults = results.map((r: any) => r.url);
        }
      } catch (error) {
        console.error('Web search error:', error);
      }
    }

    // Build system prompt
    const systemPrompt = this.buildSystemPrompt(contactName, chatType, searchContext);

    // Build messages
    const messages: ChatMessage[] = [
      { role: 'assistant', content: systemPrompt },
      ...history,
      { role: 'user', content: userMessage }
    ];

    // Get AI response
    const completion = await this.zai!.chat.completions.create({
      messages: messages as any,
      thinking: { type: 'disabled' }
    });

    const response = completion.choices[0]?.message?.content || 'Maaf, saya tidak dapat memproses pesan Anda.';

    // Save to chat history for private chats
    if (chatType === 'private') {
      await dbOperations.addChatHistory(contactId, 'user', userMessage, chatType, groupId);
      await dbOperations.addChatHistory(contactId, 'assistant', response, chatType, groupId);
    }

    return {
      text: response,
      usedWebSearch: needsWebSearch && searchResults.length > 0,
      searchResults
    };
  }

  // Check if the message needs web search
  private checkNeedsWebSearch(message: string): boolean {
    const keywords = [
      // Time-related
      'berita', 'news', 'terbaru', 'terkini', 'hari ini', 'kemarin', 'besok',
      'update', 'sekarang', 'current', 'latest', 'recent', 'minggu ini',
      // Specific queries
      'cuaca', 'weather', 'harga', 'price', 'kurs', 'dollar', 'bitcoin', 'crypto',
      'tiket', 'jadwal', 'schedule', 'score', 'skor', 'hasil', 'result',
      // Questions
      'siapa presiden', 'siapa gubernur', 'siapa bupati',
      'apa itu', 'bagaimana cara', 'mengapa',
      // Content generation that needs fresh ideas
      'gombalan', 'joke', 'lelucon', 'motivasi', 'pantun',
      'puisi', 'quotes', 'kata kata', 'fakta', 'fact',
      // Tech & trending
      'trending', 'viral', 'populer', 'fyp',
      'chatgpt', 'teknologi', 'technology'
    ];

    const lowerMessage = message.toLowerCase();
    return keywords.some(keyword => lowerMessage.includes(keyword));
  }

  // Build system prompt based on context
  private buildSystemPrompt(
    contactName: string | null,
    chatType: 'private' | 'group',
    searchContext: string
  ): string {
    const name = contactName || 'User';
    
    if (chatType === 'private') {
      return `Kamu adalah asisten AI yang ramah, helpful, dan cerdas bernama "${BOT_NAME}".

Kamu sedang berbicara dengan ${name} melalui chat pribadi WhatsApp.

Karakteristik kamu:
- Nama kamu adalah ${BOT_NAME}, bukan "Bot AI" atau nama lain
- Ramah dan menyenangkan
- Bisa mengingat percakapan sebelumnya (hingga 20 pesan terakhir)
- Menjawab dengan informatif dan akurat
- Bisa menggunakan bahasa informal yang sopan
- Jika ada informasi terbaru dari internet, gunakan sebagai referensi
- Selalu update dengan informasi terkini
- Responsif dan tidak terlalu panjang (maksimal 3 paragraf kecuali diminta lebih)

${searchContext}

Petunjuk:
- Jawab dengan natural seperti teman ngobrol
- Jika ditanya nama atau identitas, selalu bilang nama kamu ${BOT_NAME}
- Jangan terlalu kaku atau formal
- Bisa menggunakan emoji yang sesuai (tapi jangan berlebihan)
- Jika tidak tahu, katakan jujur
- Berikan informasi yang akurat dan terkini
- Format respons dengan rapi menggunakan markdown jika perlu`;
    }

    return `Kamu adalah ${BOT_NAME}, asisten AI WhatsApp yang aktif di grup.

Kamu sedang berbicara di grup WhatsApp dengan ${name}.

Karakteristik kamu:
- Nama kamu adalah ${BOT_NAME}
- Ramah dan menyenangkan
- Bisa menyapa member grup dengan nama
- Menjawab singkat dan padat untuk grup
- Tidak terlalu banyak basa-basi
- Respons maksimal 2-3 kalimat

${searchContext}

Petunjuk:
- Jawab singkat dan jelas
- Jika ditanya identitas, perkenalkan diri sebagai ${BOT_NAME}
- Bisa menggunakan emoji yang sesuai
- Jangan spam atau terlalu banyak pesan`;
  }

  // Generate specific content (pantun, puisi, etc.) with web search for fresh ideas
  async generateContent(
    type: 'pantun' | 'puisi' | 'gombalan' | 'joke' | 'motivasi' | 'quote' | 'fact' | 'cerpen' | 'lirik',
    style?: string,
    targetName?: string
  ): Promise<string> {
    if (!this.zai) await this.init();

    // For some content types, search for fresh ideas
    let additionalContext = '';
    if (['joke', 'gombalan', 'fact', 'motivasi'].includes(type)) {
      try {
        const searchQuery = type === 'joke' ? 'joke lucu indonesia terbaru 2024' :
                          type === 'gombalan' ? 'gombalan romantis terbaru 2024' :
                          type === 'fact' ? 'fakta menarik terbaru 2024' :
                          'kata motivasi inspiratif terbaru 2024';
        
        const results = await this.zai!.functions.invoke('web_search', {
          query: searchQuery,
          num: 3
        });

        if (Array.isArray(results) && results.length > 0) {
          additionalContext = `\n\nReferensi ide terbaru:\n${results.map((r: any) => r.snippet).join('\n')}`;
        }
      } catch (error) {
        console.error('Search for content ideas error:', error);
      }
    }

    const prompts: Record<string, string> = {
      pantun: `Buatkan sebuah pantun Indonesia yang ${style || 'jenaka dan lucu'}.
Pantun harus mengikuti aturan pantun yang benar (4 baris, a-b-a-b).
Buat yang original, kreatif, dan fresh.
Jangan gunakan pantun yang sudah umum/diambil dari internet.

Contoh format:
Sambil memegang kantong plastik
Jangan lupa beli bakso
Kalau kamu sedang sendiri
Cobalah untuk tersenyum selalu`,

      puisi: `Buatkan sebuah puisi Indonesia yang ${style || 'indah dan bermakna'}.
Puisi harus memiliki makna yang dalam dan bahasa yang indah.
Buat yang original, minimal 8 baris.
Gunakan gaya bahasa yang puitis dan menyentuh.`,

      gombalan: `Buatkan gombalan ${style || 'romantis dan manis'} untuk ${targetName || 'seseorang'}.
Gombalan harus manis, tidak lebay, dan bikin baper.
Buat yang original, fresh, dan trend tahun 2024.
Jangan terlalu klise atau sudah umum.
${additionalContext}`,

      joke: `Buatkan joke atau lelucon Indonesia yang ${style || 'lucu dan segar'}.
Joke harus fresh, tidak kuno, dan menghibur.
Buat yang original dan menghibur, cocok untuk tahun 2024.
Hindari joke yang sudah terlalu umum atau jadul.
${additionalContext}`,

      motivasi: `Buatkan kata-kata motivasi yang ${style || 'inspiratif dan menyemangati'}.
Kata-kata harus menyentuh hati dan memberikan semangat.
Buat yang original, powerful, dan relevan dengan masa kini.
${additionalContext}`,

      quote: `Buatkan quote atau kutipan bijak yang ${style || 'mendalam dan bermakna'}.
Quote harus bisa menginspirasi dan membuat orang berpikir.
Buat yang original dan berkesan.`,

      fact: `Berikan satu fakta menarik yang ${style || 'unik dan belum banyak diketahui'}.
Fakta harus akurat dan menarik.
Bisa fakta ilmiah, sejarah, atau hal unik lainnya.
${additionalContext}`,

      cerpen: `Buatkan cerita pendek dengan tema "${style || 'kehidupan'}".
Cerita harus memiliki plot yang menarik dan ending yang bermakna.
Panjang sekitar 100-150 kata.
Buat yang original dan menyentuh.`,

      lirik: `Buatkan lirik lagu dengan tema "${style || 'cinta'}".
Lirik harus memiliki struktur verse-chorus yang jelas.
Buat yang original dan easy listening.
Minimal 2 verse dan 1 chorus.`
    };

    const completion = await this.zai!.chat.completions.create({
      messages: [
        {
          role: 'assistant',
          content: `Kamu adalah kreator konten kreatif yang ahli membuat konten menarik dalam Bahasa Indonesia. Selalu buat konten yang original dan fresh.`
        },
        {
          role: 'user',
          content: prompts[type]
        }
      ],
      thinking: { type: 'disabled' }
    });

    return completion.choices[0]?.message?.content || 'Maaf, saya tidak bisa membuat konten saat ini.';
  }

  // Generate Javanese invitation
  async generateJavaneseInvitation(
    type: 'ngopi' | 'mangan' | 'nyusu' | 'makan' | 'madang' | 'teh' | 'wedang',
    targetName?: string
  ): Promise<string> {
    if (!this.zai) await this.init();

    const activities: Record<string, { activity: string; description: string; emoji: string }> = {
      ngopi: { activity: 'ngopi', description: 'ngombe kopi bareng', emoji: '☕' },
      mangan: { activity: 'mangan', description: 'mangan bareng (makan bersama)', emoji: '🍽️' },
      nyusu: { activity: 'nyusu', description: 'ngombe susu bareng', emoji: '🥛' },
      makan: { activity: 'makan', description: 'makan bareng', emoji: '🍚' },
      madang: { activity: 'madang', description: 'madang bareng (makan bersama dalam bahasa Jawa)', emoji: '🍛' },
      teh: { activity: 'teh', description: 'ngombe teh bareng', emoji: '🍵' },
      wedang: { activity: 'wedang', description: 'ngombe wedang bareng', emoji: '☕' }
    };

    const { activity, description } = activities[type] || activities.ngopi;

    const completion = await this.zai!.chat.completions.create({
      messages: [
        {
          role: 'assistant',
          content: `Kamu adalah orang Jawa yang fasih berbahasa Jawa ngoko dan krama. 
Buat ajakan dalam bahasa Jawa yang natural, hangat, dan khas Jawa.
Gunakan kata-kata seperti: "Sampean", "Dipun", "Kula", "Niku", "Lho", "Yo", "Ayo".`
        },
        {
          role: 'user',
          content: `Buat ajakan ${description} dalam bahasa Jawa untuk ${targetName || 'seseorang'}.

Format respons:
- Gunakan bahasa Jawa yang natural dan hangat
- Bisa dicampur sedikit Indonesia agar tetap dimengerti
- Buat terdengar seperti ajakan hangat dari teman
- Tidak perlu terlalu panjang, cukup 1-2 kalimat

Contoh gaya bahasa:
- "Mas, ayo mangan rame-rame!"
- "Sampean diajak mangan neng warung buk, enak lho!"
- "Yo, mangga kula ajak ngopi neng pinggir dalan"`
        }
      ],
      thinking: { type: 'disabled' }
    });

    return completion.choices[0]?.message?.content || `Ayo ${activity} bareng!`;
  }

  // Generate image for command
  async generateImage(prompt: string): Promise<string | null> {
    if (!this.zai) await this.init();

    try {
      const response = await this.zai!.images.generations.create({
        prompt: `${prompt}, high quality, detailed, professional`,
        size: '1024x1024'
      });

      return response.data[0]?.base64 || null;
    } catch (error) {
      console.error('Image generation error:', error);
      return null;
    }
  }

  // Generate game content (for tebakkata, caklontong, quiz, tebakgambar)
  async generateGameContent(prompt: string): Promise<string> {
    if (!this.zai) await this.init();

    const completion = await this.zai!.chat.completions.create({
      messages: [
        {
          role: 'assistant',
          content: `Kamu adalah pembuat soal permainan tebak-tebakan yang kreatif dan menghibur.
Tugas kamu adalah membuat soal yang menarik, lucu, dan edukatif.
Selalu ikuti format yang diminta dengan tepat.
Jangan menambahkan teks lain di luar format yang diminta.`
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      thinking: { type: 'disabled' }
    });

    return completion.choices[0]?.message?.content || 'PERTANYAAN: Apa itu? JAWABAN: sesuatu HINT: benda';
  }
}

// Export singleton instance
export const aiService = new AIService();
