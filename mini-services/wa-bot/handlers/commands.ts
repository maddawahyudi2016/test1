import { aiService } from '../lib/ai-service.js';
import { dbOperations } from '../lib/db.js';
import { imageManager } from '../lib/image-manager.js';
import { 
  startGame, 
  answerGame, 
  getGameHint, 
  surrenderGame,
  getPlayerScore, 
  getGroupRanking,
  hasActiveGame
} from '../lib/game-service.js';
import type { Message, GroupMetadata } from 'whatsapp-web.js';

// Types
interface CommandContext {
  message: Message;
  body: string;
  senderId: string;
  senderNumber: string;
  senderName: string;
  chatId: string;
  isGroup: boolean;
  groupName?: string;
  groupMetadata?: GroupMetadata;
  mentionedIds: string[];
}

interface CommandResult {
  response: string;
  imageBase64?: string;
  command: string;
  mentions?: string[];
}

// Rate limit tracking (groupId -> last used timestamp)
const rateLimitCache = new Map<string, Map<string, number>>();
const RATE_LIMIT_MS = 3 * 60 * 1000; // 3 minutes

// Check rate limit
function checkRateLimit(chatId: string, command: string): { allowed: boolean; remainingSeconds: number } {
  if (!rateLimitCache.has(chatId)) {
    rateLimitCache.set(chatId, new Map());
  }
  
  const chatRates = rateLimitCache.get(chatId)!;
  const lastUsed = chatRates.get(command) || 0;
  const now = Date.now();
  const elapsed = now - lastUsed;
  
  if (elapsed >= RATE_LIMIT_MS) {
    chatRates.set(command, now);
    return { allowed: true, remainingSeconds: 0 };
  }
  
  return { 
    allowed: false, 
    remainingSeconds: Math.ceil((RATE_LIMIT_MS - elapsed) / 1000) 
  };
}

// Command definitions
const COMMANDS = {
  menu: {
    description: 'Menampilkan menu bot',
    usage: '.menu'
  },
  help: {
    description: 'Bantuan cara menggunakan bot',
    usage: '.help'
  },
  pantun: {
    description: 'Membuat pantun dengan gaya tertentu',
    usage: '.pantun [jenaka/sedih/romantis]'
  },
  puisi: {
    description: 'Membuat puisi',
    usage: '.puisi [sedih/romantis/semangat]'
  },
  gombalin: {
    description: 'Menggombali seseorang dengan gombalan terkini',
    usage: '.gombalin @mention atau .gombalin nama'
  },
  joke: {
    description: 'Membuat joke/jokes terupdate',
    usage: '.joke'
  },
  motivasi: {
    description: 'Memberikan kata motivasi',
    usage: '.motivasi'
  },
  quote: {
    description: 'Memberikan quote bijak',
    usage: '.quote'
  },
  ngopi: {
    description: 'Mengajak ngopi (bahasa Jawa) + gambar',
    usage: '.ngopi @mention atau .ngopi'
  },
  mangan: {
    description: 'Mengajak mangan/makan (bahasa Jawa) + gambar',
    usage: '.mangan @mention atau .mangan'
  },
  nyusu: {
    description: 'Mengajak minum susu (bahasa Jawa) + gambar',
    usage: '.nyusu @mention atau .nyusu'
  },
  makan: {
    description: 'Mengajak makan + gambar',
    usage: '.makan @mention atau .makan'
  },
  madang: {
    description: 'Mengajak madang (bahasa Jawa) + gambar',
    usage: '.madang @mention atau .madang'
  },
  teh: {
    description: 'Mengajak ngombe teh (bahasa Jawa) + gambar',
    usage: '.teh @mention atau .teh'
  },
  wedang: {
    description: 'Mengajak ngombe wedang (bahasa Jawa) + gambar',
    usage: '.wedang @mention atau .wedang'
  },
  ai: {
    description: 'Tanya AI (chat biasa)',
    usage: '.ai <pertanyaan>'
  },
  fact: {
    description: 'Fakta menarik terupdate',
    usage: '.fact'
  },
  cerpen: {
    description: 'Membuat cerita pendek',
    usage: '.cerpen [tema]'
  },
  lirik: {
    description: 'Membuat lirik lagu',
    usage: '.lirik [tema]'
  },
  curhat: {
    description: 'Bot akan mendengarkan curhatmu',
    usage: '.curhat <isi hati>'
  },
  // Game commands
  tebakkata: {
    description: 'Game Tebak Kata - tebak kata dari petunjuk',
    usage: '.tebakkata'
  },
  caklontong: {
    description: 'Game Cak Lontong - tebak-tebakan lucu khas Indonesia',
    usage: '.caklontong'
  },
  tebakgambar: {
    description: 'Game Tebak Gambar - tebak apa yang ada di gambar',
    usage: '.tebakgambar'
  },
  quiz: {
    description: 'Game Quiz - pengetahuan umum dengan pilihan ganda',
    usage: '.quiz'
  },
  skor: {
    description: 'Lihat skor kamu di grup (1x per 3 menit)',
    usage: '.skor'
  },
  ranking: {
    description: 'Lihat ranking di grup (1x per 3 menit)',
    usage: '.ranking'
  },
  nyerah: {
    description: 'Menyerah dari game yang sedang berlangsung',
    usage: '.nyerah atau .stop'
  }
};

// Bot name
const BOT_NAME = 'Madda Ai';

// Menu text
const MENU_TEXT = `
🤖 *${BOT_NAME.toUpperCase()}*
_Asisten AI WhatsApp yang selalu update_

📋 *DAFTAR PERINTAH:*

📦 *Utilitas:*
• .menu - Menampilkan menu bot
• .help - Bantuan cara menggunakan bot

🎨 *Kreatif:*
• .pantun - Membuat pantun (jenaka/sedih/romantis)
• .puisi - Membuat puisi
• .cerpen - Membuat cerita pendek
• .lirik - Membuat lirik lagu

💝 *Romantis:*
• .gombalin - Gombalan terkini untuk seseorang
  Contoh: .gombalin @nama

😄 *Hiburan:*
• .joke - Joke/jokes terupdate
• .motivasi - Kata motivasi
• .quote - Quote bijak
• .fact - Fakta menarik terupdate
• .curhat - Curhat ke bot

☕ *Ajakan (Bahasa Jawa) + Gambar:*
• .ngopi - Ajak ngopi (+ gambar kopi)
• .mangan - Ajak mangan/makan (+ gambar)
• .nyusu - Ajak ngombe susu (+ gambar)
• .makan - Ajak makan (+ gambar)
• .madang - Ajak madang (+ gambar)
• .teh - Ajak ngombe teh (+ gambar)
• .wedang - Ajak ngombe wedang (+ gambar)

🎮 *GAME CENTER:*
• .tebakkata - Tebak kata dari petunjuk
• .caklontong - Tebak-tebakan lucu
• .tebakgambar - Tebak gambar
• .quiz - Quiz pengetahuan
• .skor - Lihat skor kamu
• .ranking - Top skor di grup
• .nyerah - Menyerah dari game

🤖 *AI:*
• .ai <pertanyaan> - Tanya AI
  Contoh: .ai Apa itu AI?

📝 *Note:*
• Semua command diawali dengan titik (.)
• Untuk mention: .command @nama
• AI selalu update dengan info terkini
• Chat pribadi = auto reply AI
`.trim();

// Help text
const HELP_TEXT = `
🆘 *BANTUAN ${BOT_NAME.toUpperCase()}*

*CARA MENGGUNAKAN BOT:*

1️⃣ *Chat Pribadi:*
   Langsung ketik pesan, ${BOT_NAME} akan membalas dengan AI yang bisa mengingat percakapan hingga 20 pesan.

2️⃣ *Di Grup:*
   Gunakan prefix titik (.) sebelum command.
   Contoh: .menu, .joke, .motivasi

3️⃣ *Mention Orang:*
   Tag orang yang ingin disebut.
   Contoh: .ngopi @John
   Hasil: "Mas @John Sampean Diajak Ngombe Kopi..."

4️⃣ *AI Chat:*
   Di grup gunakan .ai <pertanyaan>
   Contoh: .ai apa itu AI?
   
5️⃣ *Game Center:*
   • .tebakkata - Main tebak kata
   • .caklontong - Tebak-tebakan lucu
   • .tebakgambar - Tebak dari gambar
   • .quiz - Quiz pengetahuan
   • .skor - Lihat skor kamu
   • .ranking - Top skor di grup
   • .nyerah - Menyerah dari game
   
   *Cara main:*
   • Ketik command untuk mulai game
   • Ketik jawaban langsung (tanpa command)
   • Benar = +10 poin
   • Hanya jawaban TERCEPAT yang dapat skor!
   • 1 game per grup dalam 1 waktu
   • .skor dan .ranking dibatasi 1x per 3 menit

6️⃣ *Fitur Spesial:*
   • ${BOT_NAME} selalu update dengan info terkini
   • Bisa membuat konten kreatif
   • Mengerti bahasa Jawa
   • Beberapa command menghasilkan gambar

❓ *Butuh bantuan lagi?*
Ketik .menu untuk melihat semua perintah.
`.trim();

// Get mentioned user name
async function getMentionedName(mentionedIds: string[], groupMetadata: GroupMetadata | undefined, args: string[]): Promise<{ name: string; mention: string }> {
  if (mentionedIds.length > 0 && groupMetadata) {
    const mentionedParticipant = groupMetadata.participants.find(
      p => p.id._serialized === mentionedIds[0]
    );
    if (mentionedParticipant) {
      return { 
        name: `Mas @${mentionedParticipant.id.user}`, 
        mention: mentionedParticipant.id._serialized 
      };
    }
  } else if (args.length > 0) {
    return { name: args.join(' '), mention: '' };
  }
  return { name: 'Kawan', mention: '' };
}

export async function handleCommand(
  command: string,
  args: string[],
  context: CommandContext
): Promise<CommandResult | null> {
  const { senderName, mentionedIds, groupMetadata, chatId, senderNumber, isGroup } = context;

  // Log command
  await dbOperations.addCommandLog({
    command: `.${command}`,
    senderNumber: context.senderNumber,
    senderName: context.senderName,
    chatId: context.chatId,
    chatType: context.isGroup ? 'group' : 'private'
  });

  switch (command.toLowerCase()) {
    case 'menu':
      return { response: MENU_TEXT, command: 'menu' };

    case 'help':
      return { response: HELP_TEXT, command: 'help' };

    case 'pantun': {
      const style = args.join(' ') || 'jenaka';
      const pantun = await aiService.generateContent('pantun', style);
      return { response: pantun, command: 'pantun' };
    }

    case 'puisi': {
      const style = args.join(' ') || 'indah';
      const puisi = await aiService.generateContent('puisi', style);
      return { response: puisi, command: 'puisi' };
    }

    case 'cerpen': {
      const theme = args.join(' ') || 'kehidupan';
      const cerpen = await aiService.generateContent('cerpen', theme);
      return { response: cerpen, command: 'cerpen' };
    }

    case 'lirik': {
      const theme = args.join(' ') || 'cinta';
      const lirik = await aiService.generateContent('lirik', theme);
      return { response: lirik, command: 'lirik' };
    }

    case 'gombalin':
    case 'gombal': {
      const { name, mention } = await getMentionedName(mentionedIds, groupMetadata, args);
      const gombalan = await aiService.generateContent('gombalan', 'romantis dan manis bikin baper', name);
      
      const mentions = mention ? [mention] : undefined;
      return { 
        response: `💝 *Gombalan untuk ${name}*\n\n${gombalan}`, 
        command: 'gombalin',
        mentions 
      };
    }

    case 'joke':
    case 'jokes': {
      const joke = await aiService.generateContent('joke', 'lucu dan fresh');
      return { response: `😄 *Joke Hari Ini*\n\n${joke}`, command: 'joke' };
    }

    case 'motivasi': {
      const motivasi = await aiService.generateContent('motivasi', 'inspiratif dan menyemangati');
      return { response: `💪 *Motivasi*\n\n${motivasi}`, command: 'motivasi' };
    }

    case 'quote': {
      const quote = await aiService.generateContent('quote', 'bijak dan mendalam');
      return { response: `💭 *Quote*\n\n${quote}`, command: 'quote' };
    }

    case 'fact':
    case 'fakta': {
      const fact = await aiService.generateContent('fact', 'menarik dan terkini');
      return { response: `📚 *Fakta Menarik*\n\n${fact}`, command: 'fact' };
    }

    case 'curhat': {
      if (args.length === 0) {
        return { 
          response: '🤗 Silakan curhat saja, aku siap mendengarkan.\nContoh: .curhat hari ini aku sedih banget...', 
          command: 'curhat' 
        };
      }
      const curhatan = args.join(' ');
      const response = await aiService.generateResponse(
        `Tolong dengarkan curhatku dan berikan respons yang empatik dan supportif: ${curhatan}`,
        context.senderNumber,
        context.senderName,
        context.isGroup ? 'group' : 'private'
      );
      return { response: `🤗 *Tempat Curhat*\n\n${response.text}`, command: 'curhat' };
    }

    case 'ngopi': {
      const { name, mention } = await getMentionedName(mentionedIds, groupMetadata, args);
      const invitation = await aiService.generateJavaneseInvitation('ngopi', name);
      const imageBase64 = await imageManager.getAjakanImage('ngopi');
      
      const mentions = mention ? [mention] : undefined;
      return { 
        response: `☕ ${invitation}`, 
        imageBase64: imageBase64 || undefined,
        command: 'ngopi',
        mentions
      };
    }

    case 'mangan': {
      const { name, mention } = await getMentionedName(mentionedIds, groupMetadata, args);
      const invitation = await aiService.generateJavaneseInvitation('mangan', name);
      const imageBase64 = await imageManager.getAjakanImage('mangan');
      
      const mentions = mention ? [mention] : undefined;
      return { 
        response: `🍽️ ${invitation}`, 
        imageBase64: imageBase64 || undefined,
        command: 'mangan',
        mentions
      };
    }

    case 'nyusu': {
      const { name, mention } = await getMentionedName(mentionedIds, groupMetadata, args);
      const invitation = await aiService.generateJavaneseInvitation('nyusu', name);
      const imageBase64 = await imageManager.getAjakanImage('nyusu');
      
      const mentions = mention ? [mention] : undefined;
      return { 
        response: `🥛 ${invitation}`, 
        imageBase64: imageBase64 || undefined,
        command: 'nyusu',
        mentions
      };
    }

    case 'makan': {
      const { name, mention } = await getMentionedName(mentionedIds, groupMetadata, args);
      const invitation = await aiService.generateJavaneseInvitation('makan', name);
      const imageBase64 = await imageManager.getAjakanImage('makan');
      
      const mentions = mention ? [mention] : undefined;
      return { 
        response: `🍚 ${invitation}`, 
        imageBase64: imageBase64 || undefined,
        command: 'makan',
        mentions
      };
    }

    case 'madang': {
      const { name, mention } = await getMentionedName(mentionedIds, groupMetadata, args);
      const invitation = await aiService.generateJavaneseInvitation('madang', name);
      const imageBase64 = await imageManager.getAjakanImage('madang');
      
      const mentions = mention ? [mention] : undefined;
      return { 
        response: `🍛 ${invitation}`, 
        imageBase64: imageBase64 || undefined,
        command: 'madang',
        mentions
      };
    }

    case 'teh': {
      const { name, mention } = await getMentionedName(mentionedIds, groupMetadata, args);
      const invitation = await aiService.generateJavaneseInvitation('teh', name);
      const imageBase64 = await imageManager.getAjakanImage('teh');
      
      const mentions = mention ? [mention] : undefined;
      return { 
        response: `🍵 ${invitation}`, 
        imageBase64: imageBase64 || undefined,
        command: 'teh',
        mentions
      };
    }

    case 'wedang': {
      const { name, mention } = await getMentionedName(mentionedIds, groupMetadata, args);
      const invitation = await aiService.generateJavaneseInvitation('wedang', name);
      const imageBase64 = await imageManager.getAjakanImage('wedang');
      
      const mentions = mention ? [mention] : undefined;
      return { 
        response: `☕ ${invitation}`, 
        imageBase64: imageBase64 || undefined,
        command: 'wedang',
        mentions
      };
    }

    case 'ai': {
      if (args.length === 0) {
        return {
          response: '🤖 Gunakan .ai <pertanyaan> untuk bertanya ke AI.\nContoh: .ai Apa itu kecerdasan buatan?',
          command: 'ai'
        };
      }
      
      const question = args.join(' ');
      const contact = await dbOperations.getContact(context.senderNumber);
      
      const aiResponse = await aiService.generateResponse(
        question,
        contact?.id || context.senderNumber,
        context.senderName,
        context.isGroup ? 'group' : 'private',
        context.chatId
      );
      
      return { response: aiResponse.text, command: 'ai' };
    }

    // ==================== GAME COMMANDS ====================
    
    case 'tebakkata': {
      if (!isGroup) {
        return { response: '🎮 Game hanya bisa dimainkan di grup!', command: 'tebakkata' };
      }
      
      const result = await startGame('tebakkata', chatId, senderNumber);
      return { response: result.response, imageBase64: result.imageBase64, command: 'tebakkata' };
    }

    case 'caklontong': {
      if (!isGroup) {
        return { response: '🎮 Game hanya bisa dimainkan di grup!', command: 'caklontong' };
      }
      
      const result = await startGame('caklontong', chatId, senderNumber);
      return { response: result.response, imageBase64: result.imageBase64, command: 'caklontong' };
    }

    case 'tebakgambar': {
      if (!isGroup) {
        return { response: '🎮 Game hanya bisa dimainkan di grup!', command: 'tebakgambar' };
      }
      
      const result = await startGame('tebakgambar', chatId, senderNumber);
      return { response: result.response, imageBase64: result.imageBase64, command: 'tebakgambar' };
    }

    case 'quiz': {
      if (!isGroup) {
        return { response: '🎮 Game hanya bisa dimainkan di grup!', command: 'quiz' };
      }
      
      const result = await startGame('quiz', chatId, senderNumber);
      return { response: result.response, imageBase64: result.imageBase64, command: 'quiz' };
    }

    case 'tebakkatahint':
    case 'caklontonghint':
    case 'tebakgambarhint':
    case 'quizhint': {
      if (!isGroup) {
        return { response: '💡 Hint hanya bisa digunakan di grup!', command: command };
      }
      
      const gameType = command.replace('hint', '') as 'tebakkata' | 'caklontong' | 'tebakgambar' | 'quiz';
      const hint = await getGameHint(gameType, chatId, senderNumber, senderName);
      return { response: hint, command: command };
    }

    case 'skor':
    case 'score': {
      if (!isGroup) {
        return { response: '📊 Skor hanya bisa dilihat di grup!', command: 'skor' };
      }
      
      // Check rate limit
      const rateCheck = checkRateLimit(chatId, 'skor');
      if (!rateCheck.allowed) {
        return { 
          response: `⏳ Tunggu ${rateCheck.remainingSeconds} detik lagi sebelum menggunakan .skor lagi.`, 
          command: 'skor' 
        };
      }
      
      const skor = await getPlayerScore(chatId, senderNumber, senderName);
      return { response: skor, command: 'skor' };
    }

    case 'ranking':
    case 'rank': {
      if (!isGroup) {
        return { response: '🏆 Ranking hanya bisa dilihat di grup!', command: 'ranking' };
      }
      
      // Check rate limit
      const rateCheck = checkRateLimit(chatId, 'ranking');
      if (!rateCheck.allowed) {
        return { 
          response: `⏳ Tunggu ${rateCheck.remainingSeconds} detik lagi sebelum menggunakan .ranking lagi.`, 
          command: 'ranking' 
        };
      }
      
      const ranking = await getGroupRanking(chatId);
      return { response: ranking, command: 'ranking' };
    }

    case 'nyerah':
    case 'stop':
    case 'surrender': {
      if (!isGroup) {
        return { response: '🏳️ Menyerah hanya bisa digunakan di grup saat ada game berlangsung!', command: 'nyerah' };
      }
      
      const result = await surrenderGame(chatId, senderNumber, senderName);
      return { response: result, command: 'nyerah' };
    }

    default:
      return null;
  }
}

// Handle game answers (messages that might be answers to active games)
export async function handleGameAnswer(
  chatId: string,
  senderNumber: string,
  senderName: string,
  message: string
): Promise<{ response: string; wasGameAnswer: boolean; gameEnded: boolean }> {
  // Check for active games in this group
  const activeSession = await dbOperations.getActiveGameSession(chatId);
  
  if (!activeSession) {
    return { response: '', wasGameAnswer: false, gameEnded: false };
  }

  // This might be an answer to the active game
  const result = await answerGame(
    activeSession.gameType as 'tebakkata' | 'caklontong' | 'tebakgambar' | 'quiz',
    chatId,
    senderNumber,
    senderName,
    message
  );

  // If game was already answered (empty response), don't respond
  if (result.gameEnded && result.response === '') {
    return { response: '', wasGameAnswer: true, gameEnded: true };
  }

  return { response: result.response, wasGameAnswer: true, gameEnded: result.gameEnded };
}

export { COMMANDS };
