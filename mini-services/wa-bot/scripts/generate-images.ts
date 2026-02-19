#!/usr/bin/env bun
// Script to generate ajakan images

import ZAI from 'z-ai-web-dev-sdk';
import fs from 'fs';
import path from 'path';

const ASSETS_DIR = path.join(process.cwd(), 'assets');
const AJAKAN_DIR = path.join(ASSETS_DIR, 'ajakan');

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

async function generateImages() {
  console.log('🚀 Starting image generation...\n');
  
  const zai = await ZAI.create();
  console.log('✅ AI initialized\n');
  
  // Ensure directories exist
  if (!fs.existsSync(AJAKAN_DIR)) {
    fs.mkdirSync(AJAKAN_DIR, { recursive: true });
  }
  
  for (const [type, prompts] of Object.entries(AJAKAN_PROMPTS)) {
    const typeDir = path.join(AJAKAN_DIR, type);
    if (!fs.existsSync(typeDir)) {
      fs.mkdirSync(typeDir, { recursive: true });
    }
    
    // Check existing
    const existingFiles = fs.readdirSync(typeDir).filter(f => f.endsWith('.png'));
    console.log(`📁 ${type}: ${existingFiles.length}/3 images`);
    
    if (existingFiles.length >= 3) {
      console.log(`   ✅ Already complete\n`);
      continue;
    }
    
    // Generate missing images
    for (let i = existingFiles.length; i < 3; i++) {
      const prompt = prompts[i % prompts.length];
      console.log(`   🎨 Generating ${type} image ${i + 1}/3...`);
      console.log(`   📝 Prompt: ${prompt.substring(0, 50)}...`);
      
      try {
        const response = await zai.images.generations.create({
          prompt: `${prompt}, high quality, detailed`,
          size: '512x512'
        });
        
        const base64 = response.data[0]?.base64;
        if (base64) {
          const filename = `${type}_${String(i + 1).padStart(2, '0')}.png`;
          const filepath = path.join(typeDir, filename);
          const buffer = Buffer.from(base64, 'base64');
          fs.writeFileSync(filepath, buffer);
          console.log(`   ✅ Saved: ${filename}\n`);
        }
      } catch (error: any) {
        console.error(`   ❌ Error: ${error.message}\n`);
      }
      
      // Small delay
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  }
  
  // Summary
  console.log('\n📊 GENERATION SUMMARY:');
  let total = 0;
  for (const type of Object.keys(AJAKAN_PROMPTS)) {
    const typeDir = path.join(AJAKAN_DIR, type);
    const files = fs.readdirSync(typeDir).filter(f => f.endsWith('.png'));
    total += files.length;
    console.log(`   ${type}: ${files.length} images`);
  }
  console.log(`\n✅ Total: ${total} images generated`);
}

generateImages().then(() => {
  console.log('\n🎉 Image generation complete!');
  process.exit(0);
}).catch((error) => {
  console.error('Error:', error);
  process.exit(1);
});
