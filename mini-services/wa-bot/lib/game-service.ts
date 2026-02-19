import { aiService } from './ai-service.js';
import { dbOperations } from './db.js';
import { imageManager } from './image-manager.js';

// Game types
type GameType = 'tebakkata' | 'caklontong' | 'tebakgambar' | 'quiz';

interface GameQuestion {
  question: string;
  answer: string;
  hint?: string;
  options?: string[];
  imageUrl?: string;
  alternateAnswers?: string[];
}

interface GameResult {
  response: string;
  imageBase64?: string;
  isCorrect: boolean;
  points: number;
  gameEnded: boolean;
}

// Score constants
const SCORES = {
  CORRECT: 10,
  WRONG: -5,
  TIMEOUT: 0,
  HINT_PENALTY: -2
};

// Track sessions that have been answered (to prevent double responses)
const answeredSessions = new Set<string>();

// Generate game questions using AI
export async function generateTebakKata(): Promise<GameQuestion> {
  const prompt = `Buat satu soal tebak kata dalam Bahasa Indonesia untuk permainan tebak-tebakan.
Format respons HARUS persis seperti ini (jangan tambahkan teks lain):

PERTANYAAN: [clue/petunjuk tentang kata]
JAWABAN: [kata yang harus ditebak]
HINT: [hint tambahan jika sulit]

Contoh:
PERTANYAAN: Aku punya mata tapi tidak bisa melihat. Apa aku?
JAWABAN: Mata angin
HINT: Berhubungan dengan arah

Buat yang kreatif dan menarik!`;

  const response = await aiService.generateGameContent(prompt);
  return parseGameResponse(response, 'tebakkata');
}

export async function generateCakLontong(): Promise<GameQuestion> {
  const prompt = `Buat satu soal cak lontong (tebak-tebakan lucu khas Indonesia).
Format respons HARUS persis seperti ini (jangan tambahkan teks lain):

PERTANYAAN: [pertanyaan tebak-tebakan lucu]
JAWABAN: [jawaban yang lucu dan berisi permainan kata]
HINT: [hint yang tidak terlalu jelas]

Contoh:
PERTANYAAN: Kenapa kalo lagi hujan kita pake payung?
JAWABAN: Kalo pake tameng nanti kesamber petir
HINT: Ada hubungannya dengan benda yang dipakai

Buat yang lucu dan khas Indonesia!`;

  const response = await aiService.generateGameContent(prompt);
  return parseGameResponse(response, 'caklontong');
}

export async function generateQuiz(): Promise<GameQuestion> {
  const prompt = `Buat satu soal quiz pengetahuan umum dalam Bahasa Indonesia dengan 4 pilihan ganda.
Format respons HARUS persis seperti ini (jangan tambahkan teks lain):

PERTANYAAN: [pertanyaan pengetahuan umum]
PILIHAN: A. [pilihan A] | B. [pilihan B] | C. [pilihan C] | D. [pilihan D]
JAWABAN: [huruf pilihan yang benar, misal: A]
HINT: [hint untuk membantu menjawab]

Contoh:
PERTANYAAN: Ibu kota provinsi Jawa Timur adalah...
PILIHAN: A. Semarang | B. Surabaya | C. Malang | D. Kediri
JAWABAN: B
HINT: Kota terbesar kedua di Indonesia

Buat yang edukatif dan menarik!`;

  const response = await aiService.generateGameContent(prompt);
  return parseGameResponse(response, 'quiz');
}

export async function generateTebakGambar(): Promise<GameQuestion> {
  const prompt = `Buat satu soal tebak gambar. Berikan petunjuk tentang gambar yang harus ditebak.
Format respons HARUS persis seperti ini (jangan tambahkan teks lain):

PERTANYAAN: [deskripsi singkat tentang gambar yang harus ditebak]
JAWABAN: [jawaban UTAMA, misal: panda]
JAWABAN_ALTERNATIF: [jawaban lain yang benar, pisahkan dengan koma, misal: beruang panda, panda besar]
HINT: [hint tambahan]
DESKRIPSI_GAMBAR: [deskripsi detail untuk generate gambar, misal: cute panda eating bamboo, cartoon style]

Contoh:
PERTANYAAN: Bendera negara dengan bintang putih dan garis merah putih
JAWABAN: amerika
JAWABAN_ALTERNATIF: USA, United States, Amerika Serikat
HINT: Negara adi daya
DESKRIPSI_GAMBAR: flag of United States of America, waving, clear blue sky background

Contoh 2:
PERTANYAAN: Hewan berkaki empat yang suka menggonggong
JAWABAN: anjing
JAWABAN_ALTERNATIF: dog, doggy
HINT: Hewan peliharaan paling populer
DESKRIPSI_GAMBAR: cute dog cartoon style, happy expression, colorful

Buat yang menarik dan mudah ditebak dari gambar! Jawaban harus SEDERHANA dan mudah diingat!`;

  const response = await aiService.generateGameContent(prompt);
  return parseGameResponse(response, 'tebakgambar');
}

// Parse game response from AI
function parseGameResponse(response: string, gameType: GameType): GameQuestion {
  const lines = response.split('\n').filter(l => l.trim());
  const result: GameQuestion = { question: '', answer: '', alternateAnswers: [] };

  for (const line of lines) {
    if (line.startsWith('PERTANYAAN:')) {
      result.question = line.replace('PERTANYAAN:', '').trim();
    } else if (line.startsWith('JAWABAN:')) {
      result.answer = line.replace('JAWABAN:', '').trim();
    } else if (line.startsWith('JAWABAN_ALTERNATIF:')) {
      const alts = line.replace('JAWABAN_ALTERNATIF:', '').trim();
      result.alternateAnswers = alts.split(',').map(a => a.trim().toLowerCase());
    } else if (line.startsWith('HINT:')) {
      result.hint = line.replace('HINT:', '').trim();
    } else if (line.startsWith('PILIHAN:')) {
      const optionsStr = line.replace('PILIHAN:', '').trim();
      result.options = optionsStr.split('|').map(o => o.trim());
    } else if (line.startsWith('DESKRIPSI_GAMBAR:')) {
      result.imageUrl = line.replace('DESKRIPSI_GAMBAR:', '').trim();
    }
  }

  // Fallback if parsing fails
  if (!result.question) {
    result.question = 'Tebak apa yang aku pikirkan?';
    result.answer = 'cinta';
    result.hint = 'Hubungan antar manusia';
  }

  return result;
}

// Check if there's ANY active game in the group (game locking)
export async function hasActiveGame(groupId: string): Promise<{ hasGame: boolean; gameType?: string; question?: string }> {
  const session = await dbOperations.getActiveGameSession(groupId);
  
  if (session) {
    return {
      hasGame: true,
      gameType: session.gameType,
      question: session.question
    };
  }
  
  return { hasGame: false };
}

// Start a new game
export async function startGame(
  gameType: GameType,
  groupId: string,
  createdBy: string
): Promise<{ response: string; imageBase64?: string }> {
  // Check if there's already ANY active game in this group (game locking)
  const activeGame = await hasActiveGame(groupId);
  
  if (activeGame.hasGame) {
    const timeLeft = await getSessionTimeLeft(groupId);
    return {
      response: `⏳ *GAME SEDANG BERLANGSUNG!*

Masih ada game *${activeGame.gameType}* yang sedang berlangsung di grup ini!

❓ ${activeGame.question}

⏱️ Waktu tersisa: ${timeLeft} detik

Ketik jawabanmu langsung atau:
• .${activeGame.gameType}hint - untuk bantuan
• .nyerah - untuk menyerah dan lihat jawaban`
    };
  }

  // Generate new question
  let question: GameQuestion;
  switch (gameType) {
    case 'tebakkata':
      question = await generateTebakKata();
      break;
    case 'caklontong':
      question = await generateCakLontong();
      break;
    case 'quiz':
      question = await generateQuiz();
      break;
    case 'tebakgambar':
      question = await generateTebakGambar();
      break;
    default:
      question = await generateTebakKata();
  }

  // Create game session
  const session = await dbOperations.createGameSession({
    groupId,
    gameType,
    question: question.question,
    answer: question.answer.toLowerCase(),
    hint: question.hint,
    options: question.options ? JSON.stringify(question.options) : undefined,
    createdBy,
    durationMinutes: 3
  });

  // Clear any previous answer tracking for this session
  answeredSessions.delete(session.id);

  // Format response based on game type
  let response = '';
  const gameEmoji: Record<GameType, string> = {
    tebakkata: '📝',
    caklontong: '🎯',
    tebakgambar: '🖼️',
    quiz: '❓'
  };

  switch (gameType) {
    case 'quiz':
      response = `${gameEmoji[gameType]} *QUIZ PENGETAHUAN*\n\n${question.question}\n\n`;
      if (question.options) {
        question.options.forEach((opt) => {
          response += `${opt}\n`;
        });
      }
      response += `\n⏱️ Waktu: 3 menit | 💡 Hint: .${gameType}hint`;
      break;
    case 'tebakgambar':
      response = `${gameEmoji[gameType]} *TEBAK GAMBAR*\n\nApa yang ada di gambar ini?\n\n⏱️ Waktu: 3 menit | 💡 Hint: .${gameType}hint`;
      break;
    default:
      response = `${gameEmoji[gameType]} *${gameType.toUpperCase()}*\n\n${question.question}\n\n⏱️ Waktu: 3 menit | 💡 Hint: .${gameType}hint`;
  }

  // Handle image for tebakgambar using image manager
  let imageBase64: string | undefined;
  if (gameType === 'tebakgambar') {
    const imageResult = await imageManager.getOrGenerateGameImage(
      question.question,
      question.answer,
      question.imageUrl || question.answer,
      question.hint || '',
      question.alternateAnswers || []
    );
    
    if (imageResult) {
      imageBase64 = imageResult.base64;
      
      // Update the question with asset data if using existing asset
      if (imageResult.question !== question.question) {
        question.question = imageResult.question;
        question.answer = imageResult.answer;
        question.alternateAnswers = imageResult.alternateAnswers;
        question.hint = imageResult.hint;
        
        // Update the game session with the new question data
        await dbOperations.createGameSession({
          groupId,
          gameType,
          question: question.question,
          answer: question.answer.toLowerCase(),
          hint: question.hint,
          createdBy,
          durationMinutes: 3
        });
      }
    }
  }

  return { response, imageBase64 };
}

// Get session time left
async function getSessionTimeLeft(groupId: string): Promise<number> {
  const session = await dbOperations.getActiveGameSession(groupId);
  if (!session) return 0;
  return Math.max(0, Math.ceil((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
}

// Answer a game (only first correct answer gets points)
export async function answerGame(
  gameType: GameType,
  groupId: string,
  userId: string,
  userName: string,
  answer: string
): Promise<GameResult> {
  // Get active game session
  const session = await dbOperations.getActiveGameSession(groupId);
  
  if (!session) {
    return {
      response: `❌ Tidak ada game yang sedang berlangsung.\nMulai game baru dengan .tebakkata, .caklontong, .tebakgambar, atau .quiz`,
      isCorrect: false,
      points: 0,
      gameEnded: false
    };
  }

  // Check if this session was already answered (prevent double response)
  if (answeredSessions.has(session.id)) {
    return {
      response: '', // Empty response - game already ended
      isCorrect: false,
      points: 0,
      gameEnded: true
    };
  }

  // Check answer (case insensitive, trim)
  const userAnswer = answer.toLowerCase().trim();
  const correctAnswer = session.answer.toLowerCase().trim();
  
  // Check if answer is correct (allow partial match for some cases)
  let isCorrect = userAnswer === correctAnswer;
  
  // Allow partial match if length >= 3
  if (!isCorrect && userAnswer.length >= 3) {
    isCorrect = correctAnswer.includes(userAnswer) || userAnswer.includes(correctAnswer);
  }

  if (isCorrect) {
    // Mark session as answered immediately (prevent race condition)
    answeredSessions.add(session.id);
    
    // End the game session
    await dbOperations.endGameSession(session.id);
    
    // Get or create player score
    const contact = await dbOperations.getContact(userId);
    if (contact) {
      await dbOperations.upsertGameScore(groupId, userId, contact.id, userName);
      await dbOperations.updateGameScore(groupId, userId, session.gameType as GameType, SCORES.CORRECT, true);
    }

    return {
      response: `🎉 *BENAR!*\n\nJawaban: ${session.answer}\n\n🏆 +${SCORES.CORRECT} poin untuk ${userName}!\n\nKetik .tebakkata, .caklontong, .tebakgambar, atau .quiz untuk bermain lagi.`,
      isCorrect: true,
      points: SCORES.CORRECT,
      gameEnded: true
    };
  } else {
    // Wrong answer - just notify, game continues
    return {
      response: `❌ Salah! Coba lagi.\n\nKetik .${session.gameType}hint untuk bantuan.`,
      isCorrect: false,
      points: 0,
      gameEnded: false
    };
  }
}

// Get hint for current game
export async function getGameHint(
  gameType: GameType,
  groupId: string,
  userId: string,
  userName: string
): Promise<string> {
  const session = await dbOperations.getActiveGameSession(groupId);
  
  if (!session) {
    return `❌ Tidak ada game yang sedang berlangsung.`;
  }

  // Check if game type matches
  if (session.gameType !== gameType) {
    return `💡 Hint hanya untuk game ${session.gameType} yang sedang berlangsung.\n\nKetik .${session.gameType}hint`;
  }

  if (!session.hint) {
    return `💡 Maaf, tidak ada hint tersedia untuk game ini.`;
  }

  // For quiz, show which options are wrong
  if (gameType === 'quiz' && session.options) {
    const options = JSON.parse(session.options);
    const wrongOptions = options.filter((o: string) => !o.toLowerCase().includes(session.answer.toLowerCase()));
    const randomWrong = wrongOptions[Math.floor(Math.random() * wrongOptions.length)];
    return `💡 *HINT*\n\n${session.hint}\n\n❌ Bukan: ${randomWrong}`;
  }

  return `💡 *HINT*\n\n${session.hint}`;
}

// Skip/surrender current game (show answer)
export async function surrenderGame(
  groupId: string,
  userId: string,
  userName: string
): Promise<string> {
  const session = await dbOperations.getActiveGameSession(groupId);
  
  if (!session) {
    return `❌ Tidak ada game yang sedang berlangsung.`;
  }

  // Mark as answered to prevent double response
  answeredSessions.add(session.id);
  
  // End the game session
  await dbOperations.endGameSession(session.id);
  
  return `🏳️ *MENYERAH!*\n\nJawaban yang benar: *${session.answer}*\n\nKetik .tebakkata, .caklontong, .tebakgambar, atau .quiz untuk bermain lagi!`;
}

// Get player score
export async function getPlayerScore(
  groupId: string,
  userId: string,
  userName: string
): Promise<string> {
  const contact = await dbOperations.getContact(userId);
  if (!contact) {
    return `📊 Belum ada skor untuk ${userName}.\nMain game untuk mendapatkan skor!`;
  }

  const score = await dbOperations.getGameScore(groupId, userId);
  if (!score) {
    return `📊 Belum ada skor untuk ${userName}.\nMain game untuk mendapatkan skor!`;
  }

  // Get ranking
  const ranking = await dbOperations.getGroupRanking(groupId, 100);
  const playerRank = ranking.findIndex(r => r.userId === userId) + 1;

  return `📊 *SKOR KAMU*\n
👤 Nama: ${score.playerName}
🏆 Total Skor: ${score.totalScore} poin
📈 Ranking: #${playerRank} di grup ini

Perolehan:
📝 Tebak Kata: ${score.tebakkata} poin
🎯 Cak Lontong: ${score.caklontong} poin
🖼️ Tebak Gambar: ${score.tebakgambar} poin
❓ Quiz: ${score.quiz} poin

🎮 Game Dimainkan: ${score.gamesPlayed}
✅ Game Menang: ${score.gamesWon}`;
}

// Get group ranking
export async function getGroupRanking(groupId: string): Promise<string> {
  const ranking = await dbOperations.getGroupRanking(groupId, 10);
  
  if (ranking.length === 0) {
    return `🏆 *RANKING GRUP*\n\nBelum ada yang main game di grup ini.\nMulai bermain dengan .tebakkata, .quiz, .caklontong, atau .tebakgambar!`;
  }

  const medals = ['🥇', '🥈', '🥉'];
  
  let response = `🏆 *RANKING GRUP - Game Center*\n\n`;
  
  ranking.forEach((player, index) => {
    const medal = index < 3 ? medals[index] : `${index + 1}.`;
    response += `${medal} ${player.playerName} - ${player.totalScore} poin\n`;
  });

  response += `\nKetik .skor untuk lihat skor kamu!`;
  
  return response;
}

// Clean up expired games (call this periodically)
export async function cleanupExpiredGames(): Promise<void> {
  await dbOperations.cleanExpiredSessions();
}

// Clear answered sessions cache (call periodically)
export function clearAnsweredSessionsCache(): void {
  // Clear sessions older than 5 minutes
  answeredSessions.clear();
}
