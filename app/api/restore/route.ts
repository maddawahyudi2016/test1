import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

// Paths
const DB_PATH = '/home/z/my-project/db/custom.db';
const BACKUP_DIR = '/home/z/my-project/backups';

// POST - Restore from backup
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { filename, type } = body;
    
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
    
    if (type === 'database' || filename.endsWith('.db')) {
      // Restore SQLite database
      // Create backup of current database first
      if (fs.existsSync(DB_PATH)) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const currentBackup = path.join(BACKUP_DIR, `before-restore-${timestamp}.db`);
        fs.copyFileSync(DB_PATH, currentBackup);
      }
      
      // Restore the backup
      fs.copyFileSync(backupPath, DB_PATH);
      
      return NextResponse.json({
        success: true,
        message: 'Database restored successfully. Please restart the bot service for changes to take effect.',
        restoredFrom: filename
      });
    } else if (filename.endsWith('.json')) {
      // Restore from JSON backup
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      
      const backupContent = fs.readFileSync(backupPath, 'utf-8');
      const backupData = JSON.parse(backupContent);
      
      if (!backupData.data) {
        await prisma.$disconnect();
        return NextResponse.json({
          success: false,
          error: 'Invalid backup file format'
        }, { status: 400 });
      }
      
      const { contacts, gameScores, settings } = backupData.data;
      
      // Restore contacts
      if (contacts && contacts.length > 0) {
        for (const contact of contacts) {
          try {
            await prisma.contact.upsert({
              where: { phoneNumber: contact.phoneNumber },
              update: {
                name: contact.name,
                pushname: contact.pushname,
                profilePicUrl: contact.profilePicUrl,
                lastSeen: contact.lastSeen ? new Date(contact.lastSeen) : null
              },
              create: {
                phoneNumber: contact.phoneNumber,
                name: contact.name,
                pushname: contact.pushname,
                isGroup: contact.isGroup || false,
                profilePicUrl: contact.profilePicUrl,
                lastSeen: contact.lastSeen ? new Date(contact.lastSeen) : null
              }
            });
          } catch (e) {
            // Skip duplicates or errors
          }
        }
      }
      
      // Restore game scores
      if (gameScores && gameScores.length > 0) {
        for (const score of gameScores) {
          try {
            await prisma.gameScore.upsert({
              where: {
                groupId_userId: {
                  groupId: score.groupId,
                  userId: score.userId
                }
              },
              update: {
                totalScore: score.totalScore,
                tebakkata: score.tebakkata,
                caklontong: score.caklontong,
                tebakgambar: score.tebakgambar,
                quiz: score.quiz,
                gamesPlayed: score.gamesPlayed,
                gamesWon: score.gamesWon,
                playerName: score.playerName
              },
              create: {
                groupId: score.groupId,
                userId: score.userId,
                contactId: score.contactId,
                playerName: score.playerName,
                totalScore: score.totalScore,
                tebakkata: score.tebakkata,
                caklontong: score.caklontong,
                tebakgambar: score.tebakgambar,
                quiz: score.quiz,
                gamesPlayed: score.gamesPlayed,
                gamesWon: score.gamesWon
              }
            });
          } catch (e) {
            // Skip errors
          }
        }
      }
      
      // Restore settings
      if (settings && settings.length > 0) {
        for (const setting of settings) {
          try {
            await prisma.botSetting.upsert({
              where: { key: setting.key },
              update: { value: setting.value },
              create: { key: setting.key, value: setting.value, description: setting.description }
            });
          } catch (e) {
            // Skip errors
          }
        }
      }
      
      await prisma.$disconnect();
      
      return NextResponse.json({
        success: true,
        message: 'Data restored successfully',
        restoredFrom: filename,
        stats: {
          contacts: contacts?.length || 0,
          gameScores: gameScores?.length || 0,
          settings: settings?.length || 0
        }
      });
    }
    
    return NextResponse.json({
      success: false,
      error: 'Unknown backup type'
    }, { status: 400 });
    
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error.message
    }, { status: 500 });
  }
}
