import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const BACKUP_DIR = '/home/z/my-project/backups';

// Ensure backup directory exists
function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

// POST - Upload a backup file
export async function POST(request: NextRequest) {
  try {
    ensureBackupDir();
    
    const formData = await request.formData();
    const file = formData.get('file') as File;
    
    if (!file) {
      return NextResponse.json({
        success: false,
        error: 'No file provided'
      }, { status: 400 });
    }
    
    // Check file type
    const filename = file.name;
    if (!filename.endsWith('.db') && !filename.endsWith('.json')) {
      return NextResponse.json({
        success: false,
        error: 'Invalid file type. Only .db and .json files are allowed.'
      }, { status: 400 });
    }
    
    // Security: prevent path traversal
    const safeFilename = path.basename(filename);
    
    // Add timestamp to prevent overwriting
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const newFilename = `uploaded-${timestamp}-${safeFilename}`;
    const uploadPath = path.join(BACKUP_DIR, newFilename);
    
    // Write file
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    fs.writeFileSync(uploadPath, buffer);
    
    return NextResponse.json({
      success: true,
      message: 'File uploaded successfully',
      filename: newFilename,
      size: buffer.length
    });
    
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error.message
    }, { status: 500 });
  }
}

// Configure max file size (10MB)
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb'
    }
  }
};
