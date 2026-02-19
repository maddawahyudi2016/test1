import { NextRequest, NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';

const execAsync = promisify(exec);

// Path database
const DB_PATH = '/home/z/my-project/db/custom.db';
const BACKUP_DIR = '/home/z/my-project/backups';

// Ensure backup directory exists
function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

// GET - List all backups
export async function GET() {
  try {
    ensureBackupDir();
    
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.endsWith('.db') || f.endsWith('.json'))
      .map(f => {
        const filePath = path.join(BACKUP_DIR, f);
        const stats = fs.statSync(filePath);
        return {
          filename: f,
          size: stats.size,
          createdAt: stats.birthtime,
          type: f.endsWith('.db') ? 'database' : 'data'
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return NextResponse.json({
      success: true,
      backups: files,
      dbExists: fs.existsSync(DB_PATH)
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error.message
    }, { status: 500 });
  }
}

// POST - Create backup
export async function POST(request: NextRequest) {
  try {
    ensureBackupDir();
    
    const body = await request.json().catch(() => ({}));
    const type = body.type || 'database'; // 'database' or 'data'
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    
    if (type === 'database') {
      // Backup SQLite database file
      if (!fs.existsSync(DB_PATH)) {
        return NextResponse.json({
          success: false,
          error: 'Database file not found'
        }, { status: 404 });
      }
      
      const backupFilename = `backup-${timestamp}.db`;
      const backupPath = path.join(BACKUP_DIR, backupFilename);
      
      // Copy database file
      fs.copyFileSync(DB_PATH, backupPath);
      
      return NextResponse.json({
        success: true,
        message: 'Database backup created successfully',
        filename: backupFilename,
        size: fs.statSync(backupPath).size
      });
    } else {
      // Backup as JSON (for data export)
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      
      const [contacts, chatHistories, chatLogs, gameScores, settings] = await Promise.all([
        prisma.contact.findMany(),
        prisma.chatHistory.findMany({ take: 1000 }),
        prisma.chatLog.findMany({ take: 1000 }),
        prisma.gameScore.findMany(),
        prisma.botSetting.findMany()
      ]);
      
      const backupData = {
        version: '1.0',
        createdAt: new Date().toISOString(),
        data: {
          contacts,
          chatHistories,
          chatLogs,
          gameScores,
          settings
        }
      };
      
      const backupFilename = `backup-data-${timestamp}.json`;
      const backupPath = path.join(BACKUP_DIR, backupFilename);
      
      fs.writeFileSync(backupPath, JSON.stringify(backupData, null, 2));
      
      await prisma.$disconnect();
      
      return NextResponse.json({
        success: true,
        message: 'Data backup created successfully',
        filename: backupFilename,
        size: fs.statSync(backupPath).size,
        stats: {
          contacts: contacts.length,
          chatHistories: chatHistories.length,
          chatLogs: chatLogs.length,
          gameScores: gameScores.length,
          settings: settings.length
        }
      });
    }
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error.message
    }, { status: 500 });
  }
}

// DELETE - Delete a backup
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const filename = searchParams.get('filename');
    
    if (!filename) {
      return NextResponse.json({
        success: false,
        error: 'Filename is required'
      }, { status: 400 });
    }
    
    // Security: prevent path traversal
    const safeFilename = path.basename(filename);
    const backupPath = path.join(BACKUP_DIR, safeFilename);
    
    if (!fs.existsSync(backupPath)) {
      return NextResponse.json({
        success: false,
        error: 'Backup file not found'
      }, { status: 404 });
    }
    
    fs.unlinkSync(backupPath);
    
    return NextResponse.json({
      success: true,
      message: 'Backup deleted successfully'
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error.message
    }, { status: 500 });
  }
}
