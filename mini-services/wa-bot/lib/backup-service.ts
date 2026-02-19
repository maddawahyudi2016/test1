import fs from 'fs';
import path from 'path';
import { dbOperations } from './db.js';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Paths
const DB_PATH = process.env.DATABASE_URL?.replace('file:', '') || '/home/z/my-project/db/custom.db';
const BACKUP_DIR = path.join(process.cwd(), 'backups');
const ASSETS_DIR = path.join(process.cwd(), 'assets');

// Types
interface BackupData {
  version: string;
  createdAt: string;
  botName: string;
  data: {
    contacts: any[];
    chatHistories: any[];
    chatLogs: any[];
    botSettings: any[];
    groupMembers: any[];
    commandLogs: any[];
    gameScores: any[];
    gameSessions: any[];
  };
  stats: {
    totalContacts: number;
    totalChatHistories: number;
    totalChatLogs: number;
    totalGameScores: number;
  };
}

interface BackupInfo {
  filename: string;
  createdAt: string;
  size: string;
  stats: {
    totalContacts: number;
    totalChatHistories: number;
    totalGameScores: number;
  };
}

class BackupService {
  
  // Ensure backup directory exists
  private ensureBackupDir() {
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
  }

  // Create backup
  async createBackup(): Promise<{ success: boolean; filename?: string; error?: string }> {
    try {
      this.ensureBackupDir();
      
      console.log('📦 Creating backup...');
      
      // Fetch all data
      const [
        contacts,
        chatHistories,
        chatLogs,
        botSettings,
        groupMembers,
        commandLogs,
        gameScores,
        gameSessions
      ] = await Promise.all([
        prisma.contact.findMany(),
        prisma.chatHistory.findMany(),
        prisma.chatLog.findMany({ take: 1000 }), // Limit to last 1000 logs
        prisma.botSetting.findMany(),
        prisma.groupMember.findMany(),
        prisma.commandLog.findMany({ take: 1000 }), // Limit to last 1000 logs
        prisma.gameScore.findMany(),
        prisma.gameSession.findMany()
      ]);

      // Create backup object
      const backupData: BackupData = {
        version: '1.0.0',
        createdAt: new Date().toISOString(),
        botName: 'Madda Ai',
        data: {
          contacts,
          chatHistories,
          chatLogs,
          botSettings,
          groupMembers,
          commandLogs,
          gameScores,
          gameSessions
        },
        stats: {
          totalContacts: contacts.length,
          totalChatHistories: chatHistories.length,
          totalChatLogs: chatLogs.length,
          totalGameScores: gameScores.length
        }
      };

      // Generate filename
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `backup-madda-ai-${timestamp}.json`;
      const filepath = path.join(BACKUP_DIR, filename);

      // Write backup file
      fs.writeFileSync(filepath, JSON.stringify(backupData, null, 2));
      
      const fileSize = (fs.statSync(filepath).size / 1024).toFixed(2);
      
      console.log(`✅ Backup created: ${filename} (${fileSize} KB)`);
      console.log(`   - Contacts: ${contacts.length}`);
      console.log(`   - Chat Histories: ${chatHistories.length}`);
      console.log(`   - Game Scores: ${gameScores.length}`);
      
      return { success: true, filename };
    } catch (error: any) {
      console.error('❌ Backup failed:', error);
      return { success: false, error: error.message };
    }
  }

  // Restore from backup
  async restoreBackup(backupData: BackupData): Promise<{ success: boolean; message?: string; error?: string }> {
    try {
      console.log('📥 Restoring backup...');
      
      const { data } = backupData;
      
      // Clear existing data (in correct order due to relations)
      await prisma.gameSession.deleteMany();
      await prisma.gameScore.deleteMany();
      await prisma.commandLog.deleteMany();
      await prisma.groupMember.deleteMany();
      await prisma.chatLog.deleteMany();
      await prisma.chatHistory.deleteMany();
      await prisma.botSetting.deleteMany();
      await prisma.contact.deleteMany();
      
      console.log('   - Cleared existing data');
      
      // Restore contacts first (other tables depend on it)
      if (data.contacts.length > 0) {
        for (const contact of data.contacts) {
          await prisma.contact.create({
            data: {
              id: contact.id,
              phoneNumber: contact.phoneNumber,
              name: contact.name,
              pushname: contact.pushname,
              isGroup: contact.isGroup,
              profilePicUrl: contact.profilePicUrl,
              lastSeen: contact.lastSeen ? new Date(contact.lastSeen) : null,
              createdAt: new Date(contact.createdAt),
              updatedAt: new Date(contact.updatedAt)
            }
          });
        }
        console.log(`   - Restored ${data.contacts.length} contacts`);
      }
      
      // Restore chat histories
      if (data.chatHistories.length > 0) {
        for (const history of data.chatHistories) {
          await prisma.chatHistory.create({
            data: {
              id: history.id,
              contactId: history.contactId,
              role: history.role,
              content: history.content,
              chatType: history.chatType,
              groupId: history.groupId,
              createdAt: new Date(history.createdAt)
            }
          });
        }
        console.log(`   - Restored ${data.chatHistories.length} chat histories`);
      }
      
      // Restore chat logs
      if (data.chatLogs.length > 0) {
        for (const log of data.chatLogs) {
          await prisma.chatLog.create({
            data: {
              id: log.id,
              contactId: log.contactId,
              chatId: log.chatId,
              chatType: log.chatType,
              groupName: log.groupName,
              senderNumber: log.senderNumber,
              senderName: log.senderName,
              message: log.message,
              response: log.response,
              command: log.command,
              status: log.status,
              errorMessage: log.errorMessage,
              createdAt: new Date(log.createdAt)
            }
          });
        }
        console.log(`   - Restored ${data.chatLogs.length} chat logs`);
      }
      
      // Restore bot settings
      if (data.botSettings.length > 0) {
        for (const setting of data.botSettings) {
          await prisma.botSetting.create({
            data: {
              id: setting.id,
              key: setting.key,
              value: setting.value,
              description: setting.description,
              createdAt: new Date(setting.createdAt),
              updatedAt: new Date(setting.updatedAt)
            }
          });
        }
        console.log(`   - Restored ${data.botSettings.length} settings`);
      }
      
      // Restore group members
      if (data.groupMembers.length > 0) {
        for (const member of data.groupMembers) {
          await prisma.groupMember.create({
            data: {
              id: member.id,
              groupId: member.groupId,
              memberId: member.memberId,
              phoneNumber: member.phoneNumber,
              name: member.name,
              isAdmin: member.isAdmin,
              createdAt: new Date(member.createdAt),
              updatedAt: new Date(member.updatedAt)
            }
          });
        }
        console.log(`   - Restored ${data.groupMembers.length} group members`);
      }
      
      // Restore command logs
      if (data.commandLogs.length > 0) {
        for (const log of data.commandLogs) {
          await prisma.commandLog.create({
            data: {
              id: log.id,
              command: log.command,
              senderNumber: log.senderNumber,
              senderName: log.senderName,
              chatId: log.chatId,
              chatType: log.chatType,
              response: log.response,
              createdAt: new Date(log.createdAt)
            }
          });
        }
        console.log(`   - Restored ${data.commandLogs.length} command logs`);
      }
      
      // Restore game scores
      if (data.gameScores.length > 0) {
        for (const score of data.gameScores) {
          await prisma.gameScore.create({
            data: {
              id: score.id,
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
              gamesWon: score.gamesWon,
              createdAt: new Date(score.createdAt),
              updatedAt: new Date(score.updatedAt)
            }
          });
        }
        console.log(`   - Restored ${data.gameScores.length} game scores`);
      }
      
      // Restore game sessions
      if (data.gameSessions.length > 0) {
        for (const session of data.gameSessions) {
          await prisma.gameSession.create({
            data: {
              id: session.id,
              groupId: session.groupId,
              gameType: session.gameType,
              question: session.question,
              answer: session.answer,
              hint: session.hint,
              imageUrl: session.imageUrl,
              options: session.options,
              createdBy: session.createdBy,
              createdAt: new Date(session.createdAt),
              expiresAt: new Date(session.expiresAt),
              isActive: session.isActive
            }
          });
        }
        console.log(`   - Restored ${data.gameSessions.length} game sessions`);
      }
      
      console.log('✅ Restore completed!');
      
      return { 
        success: true, 
        message: `Backup restored successfully! 
          ${data.contacts.length} contacts, 
          ${data.chatHistories.length} chat histories, 
          ${data.gameScores.length} game scores restored.` 
      };
    } catch (error: any) {
      console.error('❌ Restore failed:', error);
      return { success: false, error: error.message };
    }
  }

  // Get backup file content
  getBackupContent(filename: string): BackupData | null {
    try {
      const filepath = path.join(BACKUP_DIR, filename);
      if (!fs.existsSync(filepath)) {
        return null;
      }
      const content = fs.readFileSync(filepath, 'utf-8');
      return JSON.parse(content);
    } catch (error) {
      console.error('Error reading backup:', error);
      return null;
    }
  }

  // Get backup as base64 (for download)
  getBackupBase64(filename: string): string | null {
    try {
      const filepath = path.join(BACKUP_DIR, filename);
      if (!fs.existsSync(filepath)) {
        return null;
      }
      const content = fs.readFileSync(filepath);
      return content.toString('base64');
    } catch (error) {
      console.error('Error reading backup:', error);
      return null;
    }
  }

  // List all backups
  listBackups(): BackupInfo[] {
    try {
      this.ensureBackupDir();
      
      const files = fs.readdirSync(BACKUP_DIR)
        .filter(f => f.startsWith('backup-') && f.endsWith('.json'))
        .sort((a, b) => b.localeCompare(a)); // Sort descending (newest first)
      
      return files.map(filename => {
        const filepath = path.join(BACKUP_DIR, filename);
        const stats = fs.statSync(filepath);
        const content = fs.readFileSync(filepath, 'utf-8');
        const backupData: BackupData = JSON.parse(content);
        
        return {
          filename,
          createdAt: backupData.createdAt,
          size: (stats.size / 1024).toFixed(2) + ' KB',
          stats: backupData.stats
        };
      });
    } catch (error) {
      console.error('Error listing backups:', error);
      return [];
    }
  }

  // Delete backup
  deleteBackup(filename: string): boolean {
    try {
      const filepath = path.join(BACKUP_DIR, filename);
      if (fs.existsSync(filepath)) {
        fs.unlinkSync(filepath);
        console.log(`🗑️ Deleted backup: ${filename}`);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Error deleting backup:', error);
      return false;
    }
  }

  // Validate backup file
  validateBackup(backupData: any): { valid: boolean; error?: string } {
    try {
      if (!backupData.version) {
        return { valid: false, error: 'Invalid backup: missing version' };
      }
      if (!backupData.createdAt) {
        return { valid: false, error: 'Invalid backup: missing createdAt' };
      }
      if (!backupData.data) {
        return { valid: false, error: 'Invalid backup: missing data' };
      }
      if (!backupData.data.contacts) {
        return { valid: false, error: 'Invalid backup: missing contacts data' };
      }
      return { valid: true };
    } catch (error: any) {
      return { valid: false, error: error.message };
    }
  }
}

// Export singleton
export const backupService = new BackupService();
