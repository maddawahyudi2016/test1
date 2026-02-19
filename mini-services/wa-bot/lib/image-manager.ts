import fs from 'fs';
import path from 'path';
import ZAI from 'z-ai-web-dev-sdk';

// Paths
const ASSETS_DIR = path.join(process.cwd(), 'assets');
const GAME_DIR = path.join(ASSETS_DIR, 'game', 'tebakgambar');
const AJAKAN_DIR = path.join(ASSETS_DIR, 'ajakan');

// Types
interface GameImageMeta {
  id: string;
  filename: string;
  question: string;
  answer: string;
  alternateAnswers: string[];
  hint: string;
  createdAt: string;
  usedCount: number;
}

interface AjakanImage {
  filename: string;
  type: 'ngopi' | 'mangan' | 'nyusu' | 'makan' | 'madang' | 'teh' | 'wedang';
}

// Ajakan image descriptions
const AJAKAN_PROMPTS: Record<string, string[]> = {
  ngopi: [
    'A cup of hot coffee with steam rising, cozy cafe atmosphere, warm lighting, professional photography',
    'Indonesian kopi tubruk in a glass, traditional style, warm brown colors, appetizing',
    'Latte art in a white ceramic cup, cafe setting, soft lighting, professional food photography'
  ],
  mangan: [
    'Indonesian nasi rames with various side dishes on a plate, warm lighting, appetizing, food photography',
    'Traditional Javanese food spread on banana leaf, nasi liwet style, warm atmosphere',
    'Indonesian rice bowl with rendang and vegetables, delicious looking, food photography style'
  ],
  nyusu: [
    'A glass of fresh cold milk with cute straw, cartoon style, colorful and appealing',
    'Glass of milk with cookies beside it, warm cozy atmosphere, food photography',
    'Chocolate milk in a tall glass, delicious looking, professional photography'
  ],
  makan: [
    'Delicious Indonesian food variety on table, warm lighting, appetizing, food photography',
    'Nasi goreng Indonesia with egg and vegetables, street food style, delicious',
    'Indonesian bakso meatball soup in a bowl, steaming hot, appetizing'
  ],
  madang: [
    'Traditional Javanese communal dining, nasi tumpeng style, celebration food, colorful',
    'Indonesian feast spread on table, various dishes, warm family gathering atmosphere',
    'Nasi padang spread with multiple dishes, Indonesian cuisine, professional food photography'
  ],
  teh: [
    'A glass of hot jasmine tea with steam, traditional Indonesian style, warm lighting',
    'Indonesian teh botol in a glass with ice, refreshing, cold drink photography',
    'Traditional tea ceremony setup, Javanese style, rustic and warm atmosphere'
  ],
  wedang: [
    'Traditional Javanese wedang drink, hot ginger tea with spices, rustic clay cup',
    'Wedang jahe in traditional cup, steam rising, warm cozy atmosphere',
    'Indonesian herbal drink wedang uwuh, traditional style, warm lighting'
  ]
};

// Maximum game images before using only assets
const MAX_GAME_IMAGES = 100;

// Track last used image index for rotation
const lastUsedIndex = new Map<string, number>();

class ImageManager {
  private zai: Awaited<ReturnType<typeof ZAI.create>> | null = null;
  private initialized = false;

  async init() {
    if (this.initialized) return;
    this.zai = await ZAI.create();
    this.initialized = true;
    console.log('✅ Image Manager initialized');
    
    // Ensure directories exist
    this.ensureDirectories();
  }

  private ensureDirectories() {
    if (!fs.existsSync(ASSETS_DIR)) fs.mkdirSync(ASSETS_DIR, { recursive: true });
    if (!fs.existsSync(GAME_DIR)) fs.mkdirSync(GAME_DIR, { recursive: true });
    if (!fs.existsSync(AJAKAN_DIR)) fs.mkdirSync(AJAKAN_DIR, { recursive: true });
  }

  // ==================== AJAKAN IMAGES ====================

  // Get rotating image for ajakan (berganti-ganti)
  async getAjakanImage(type: 'ngopi' | 'mangan' | 'nyusu' | 'makan' | 'madang' | 'teh' | 'wedang'): Promise<string | null> {
    await this.init();
    
    const typeDir = path.join(AJAKAN_DIR, type);
    
    // Check if images exist for this type
    if (fs.existsSync(typeDir)) {
      const files = fs.readdirSync(typeDir).filter(f => f.endsWith('.png')).sort();
      
      if (files.length > 0) {
        // Get next index for rotation (berganti-ganti)
        const lastIndex = lastUsedIndex.get(type) ?? -1;
        const nextIndex = (lastIndex + 1) % files.length;
        
        // Save the new index
        lastUsedIndex.set(type, nextIndex);
        
        const selectedFile = files[nextIndex];
        const imagePath = path.join(typeDir, selectedFile);
        const imageBuffer = fs.readFileSync(imagePath);
        
        console.log(`📸 Using ${type} image ${nextIndex + 1}/${files.length}: ${selectedFile}`);
        
        return imageBuffer.toString('base64');
      }
    }
    
    // No images found, return null (should not happen after initialization)
    console.log(`⚠️ No images found for ${type}, generating...`);
    return null;
  }

  // Generate all ajakan images (run once at startup or on demand)
  async generateAjakanImages(): Promise<void> {
    await this.init();
    console.log('🖼️ Generating ajakan images...');
    
    for (const [type, prompts] of Object.entries(AJAKAN_PROMPTS)) {
      const typeDir = path.join(AJAKAN_DIR, type);
      if (!fs.existsSync(typeDir)) fs.mkdirSync(typeDir, { recursive: true });
      
      // Check if already have 3 images
      const existingFiles = fs.readdirSync(typeDir).filter(f => f.endsWith('.png'));
      if (existingFiles.length >= 3) {
        console.log(`  ✅ ${type}: already has ${existingFiles.length} images`);
        continue;
      }
      
      // Generate missing images
      for (let i = existingFiles.length; i < 3; i++) {
        try {
          const prompt = prompts[i % prompts.length];
          console.log(`  🎨 Generating ${type} image ${i + 1}/3...`);
          
          const response = await this.zai!.images.generations.create({
            prompt: `${prompt}, high quality, detailed`,
            size: '512x512'
          });
          
          const base64 = response.data[0]?.base64;
          if (base64) {
            const filename = `${type}_${String(i + 1).padStart(2, '0')}.png`;
            const filepath = path.join(typeDir, filename);
            const buffer = Buffer.from(base64, 'base64');
            fs.writeFileSync(filepath, buffer);
            console.log(`  ✅ Saved: ${filename}`);
          }
          
          // Small delay between generations
          await new Promise(resolve => setTimeout(resolve, 500));
        } catch (error) {
          console.error(`  ❌ Error generating ${type} image ${i + 1}:`, error);
        }
      }
    }
    
    console.log('✅ Ajakan images generation complete!');
  }

  // Check if ajakan images are ready
  areAjakanImagesReady(): boolean {
    for (const type of Object.keys(AJAKAN_PROMPTS)) {
      const typeDir = path.join(AJAKAN_DIR, type);
      if (!fs.existsSync(typeDir)) return false;
      const files = fs.readdirSync(typeDir).filter(f => f.endsWith('.png'));
      if (files.length < 3) return false;
    }
    return true;
  }

  // ==================== GAME IMAGES (TEBAK GAMBAR) ====================

  // Get count of game images
  getGameImageCount(): number {
    if (!fs.existsSync(GAME_DIR)) return 0;
    const files = fs.readdirSync(GAME_DIR).filter(f => f.endsWith('.png'));
    return files.length;
  }

  // Get all game images metadata
  getGameImagesMetadata(): GameImageMeta[] {
    const metadata: GameImageMeta[] = [];
    if (!fs.existsSync(GAME_DIR)) return metadata;
    
    const files = fs.readdirSync(GAME_DIR).filter(f => f.endsWith('.json'));
    for (const file of files) {
      try {
        const content = fs.readFileSync(path.join(GAME_DIR, file), 'utf-8');
        metadata.push(JSON.parse(content));
      } catch (e) {
        // Skip invalid files
      }
    }
    return metadata;
  }

  // Save game image
  saveGameImage(base64: string, meta: Omit<GameImageMeta, 'id' | 'createdAt' | 'usedCount'>): void {
    const id = `img_${String(this.getGameImageCount() + 1).padStart(4, '0')}`;
    const filename = `${id}.png`;
    const metaFilename = `${id}.json`;
    
    // Save image
    const imagePath = path.join(GAME_DIR, filename);
    const buffer = Buffer.from(base64, 'base64');
    fs.writeFileSync(imagePath, buffer);
    
    // Save metadata
    const metaData: GameImageMeta = {
      id,
      filename,
      createdAt: new Date().toISOString(),
      usedCount: 0,
      ...meta
    };
    fs.writeFileSync(path.join(GAME_DIR, metaFilename), JSON.stringify(metaData, null, 2));
    
    console.log(`📸 Saved game image: ${filename}`);
  }

  // Get random game image
  getRandomGameImage(): { base64: string; meta: GameImageMeta } | null {
    const metas = this.getGameImagesMetadata();
    if (metas.length === 0) return null;
    
    const randomMeta = metas[Math.floor(Math.random() * metas.length)];
    const imagePath = path.join(GAME_DIR, randomMeta.filename);
    
    if (!fs.existsSync(imagePath)) return null;
    
    const imageBuffer = fs.readFileSync(imagePath);
    
    // Update used count
    randomMeta.usedCount++;
    fs.writeFileSync(
      path.join(GAME_DIR, `${randomMeta.id}.json`), 
      JSON.stringify(randomMeta, null, 2)
    );
    
    return {
      base64: imageBuffer.toString('base64'),
      meta: randomMeta
    };
  }

  // Generate new game image and save
  async generateAndSaveGameImage(
    question: string, 
    answer: string, 
    imagePrompt: string,
    hint: string,
    alternateAnswers: string[] = []
  ): Promise<string | null> {
    await this.init();
    
    try {
      console.log(`🎨 Generating game image for: ${answer}`);
      
      const response = await this.zai!.images.generations.create({
        prompt: `${imagePrompt}, high quality, clear, recognizable, simple background`,
        size: '512x512'
      });
      
      const base64 = response.data[0]?.base64;
      if (base64) {
        this.saveGameImage(base64, {
          filename: '',
          question,
          answer: answer.toLowerCase(),
          alternateAnswers: alternateAnswers.map(a => a.toLowerCase()),
          hint
        });
        return base64;
      }
    } catch (error) {
      console.error('Error generating game image:', error);
    }
    
    return null;
  }

  // Decide whether to use asset or generate new (for tebakgambar)
  shouldUseAsset(): boolean {
    const count = this.getGameImageCount();
    
    if (count >= MAX_GAME_IMAGES) {
      // Always use asset if 100+ images
      return true;
    }
    
    // 50% chance if under 100 images
    return Math.random() > 0.5;
  }

  // Get or generate game image
  async getOrGenerateGameImage(
    question: string,
    answer: string,
    imagePrompt: string,
    hint: string,
    alternateAnswers: string[] = []
  ): Promise<{ base64: string; question: string; answer: string; hint: string; alternateAnswers: string[] } | null> {
    
    // If should use asset and have assets
    if (this.shouldUseAsset()) {
      const existing = this.getRandomGameImage();
      if (existing) {
        return {
          base64: existing.base64,
          question: existing.meta.question,
          answer: existing.meta.answer,
          hint: existing.meta.hint,
          alternateAnswers: existing.meta.alternateAnswers
        };
      }
    }
    
    // Generate new
    const base64 = await this.generateAndSaveGameImage(question, answer, imagePrompt, hint, alternateAnswers);
    
    if (base64) {
      return {
        base64,
        question,
        answer: answer.toLowerCase(),
        hint,
        alternateAnswers: alternateAnswers.map(a => a.toLowerCase())
      };
    }
    
    // Fallback to existing if available
    const existing = this.getRandomGameImage();
    if (existing) {
      return {
        base64: existing.base64,
        question: existing.meta.question,
        answer: existing.meta.answer,
        hint: existing.meta.hint,
        alternateAnswers: existing.meta.alternateAnswers
      };
    }
    
    return null;
  }

  // Get stats
  getStats() {
    return {
      gameImages: this.getGameImageCount(),
      ajakanReady: this.areAjakanImagesReady()
    };
  }
}

// Export singleton
export const imageManager = new ImageManager();
