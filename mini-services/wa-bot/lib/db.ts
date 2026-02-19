import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export default prisma;

// Helper functions for database operations
export const dbOperations = {
  // Contact operations
  async upsertContact(phoneNumber: string, name?: string, pushname?: string, isGroup = false, profilePicUrl?: string) {
    return prisma.contact.upsert({
      where: { phoneNumber },
      update: {
        name: name || undefined,
        pushname: pushname || undefined,
        profilePicUrl: profilePicUrl || undefined,
        lastSeen: new Date(),
        updatedAt: new Date()
      },
      create: {
        phoneNumber,
        name,
        pushname,
        isGroup,
        profilePicUrl,
        lastSeen: new Date()
      }
    });
  },

  async getContact(phoneNumber: string) {
    return prisma.contact.findUnique({
      where: { phoneNumber }
    });
  },

  async getAllContacts() {
    return prisma.contact.findMany({
      orderBy: { updatedAt: 'desc' }
    });
  },

  // Chat history operations
  async addChatHistory(contactId: string, role: 'user' | 'assistant', content: string, chatType: 'private' | 'group', groupId?: string) {
    return prisma.chatHistory.create({
      data: {
        contactId,
        role,
        content,
        chatType,
        groupId
      }
    });
  },

  async getChatHistory(contactId: string, limit = 20) {
    return prisma.chatHistory.findMany({
      where: { contactId },
      orderBy: { createdAt: 'desc' },
      take: limit
    });
  },

  async clearChatHistory(contactId: string) {
    return prisma.chatHistory.deleteMany({
      where: { contactId }
    });
  },

  // Chat log operations
  async addChatLog(data: {
    chatId: string;
    chatType: 'private' | 'group';
    senderNumber?: string;
    senderName?: string;
    message: string;
    response?: string;
    command?: string;
    status: 'success' | 'error' | 'pending';
    groupName?: string;
    errorMessage?: string;
    contactId?: string;
  }) {
    return prisma.chatLog.create({
      data
    });
  },

  async getChatLogs(limit = 100) {
    return prisma.chatLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        contact: true
      }
    });
  },

  // Command log operations
  async addCommandLog(data: {
    command: string;
    senderNumber?: string;
    senderName?: string;
    chatId?: string;
    chatType?: 'private' | 'group';
    response?: string;
  }) {
    return prisma.commandLog.create({
      data
    });
  },

  async getCommandStats() {
    const logs = await prisma.commandLog.groupBy({
      by: ['command'],
      _count: {
        command: true
      },
      orderBy: {
        _count: {
          command: 'desc'
        }
      }
    });
    return logs.map(log => ({
      command: log.command,
      count: log._count.command
    }));
  },

  // Bot settings operations
  async getSetting(key: string) {
    return prisma.botSetting.findUnique({
      where: { key }
    });
  },

  async setSetting(key: string, value: string, description?: string) {
    return prisma.botSetting.upsert({
      where: { key },
      update: { value, description, updatedAt: new Date() },
      create: { key, value, description }
    });
  },

  async getAllSettings() {
    return prisma.botSetting.findMany();
  },

  // Group member operations
  async upsertGroupMember(groupId: string, memberId: string, phoneNumber?: string, name?: string, isAdmin = false) {
    return prisma.groupMember.upsert({
      where: {
        groupId_memberId: { groupId, memberId }
      },
      update: {
        phoneNumber,
        name,
        isAdmin,
        updatedAt: new Date()
      },
      create: {
        groupId,
        memberId,
        phoneNumber,
        name,
        isAdmin
      }
    });
  },

  async getGroupMembers(groupId: string) {
    return prisma.groupMember.findMany({
      where: { groupId }
    });
  },

  // ==================== GAME OPERATIONS ====================

  // Game Score operations
  async upsertGameScore(groupId: string, userId: string, contactId: string, playerName: string) {
    return prisma.gameScore.upsert({
      where: {
        groupId_userId: { groupId, userId }
      },
      update: {
        playerName,
        updatedAt: new Date()
      },
      create: {
        groupId,
        userId,
        contactId,
        playerName
      }
    });
  },

  async getGameScore(groupId: string, userId: string) {
    return prisma.gameScore.findUnique({
      where: {
        groupId_userId: { groupId, userId }
      }
    });
  },

  async updateGameScore(groupId: string, userId: string, gameType: 'tebakkata' | 'caklontong' | 'tebakgambar' | 'quiz', points: number, won: boolean) {
    const existing = await prisma.gameScore.findUnique({
      where: { groupId_userId: { groupId, userId } }
    });

    if (!existing) return null;

    return prisma.gameScore.update({
      where: { id: existing.id },
      data: {
        totalScore: { increment: points },
        [gameType]: { increment: points },
        gamesPlayed: { increment: 1 },
        gamesWon: won ? { increment: 1 } : undefined,
        updatedAt: new Date()
      }
    });
  },

  async getGroupRanking(groupId: string, limit = 10) {
    return prisma.gameScore.findMany({
      where: { groupId },
      orderBy: { totalScore: 'desc' },
      take: limit
    });
  },

  async getGlobalRanking(limit = 10) {
    // Get aggregated scores across all groups
    const scores = await prisma.gameScore.groupBy({
      by: ['userId', 'playerName'],
      _sum: {
        totalScore: true,
        gamesWon: true,
        gamesPlayed: true
      },
      orderBy: {
        _sum: {
          totalScore: 'desc'
        }
      },
      take: limit
    });

    return scores.map((s, i) => ({
      rank: i + 1,
      userId: s.userId,
      playerName: s.playerName,
      totalScore: s._sum.totalScore || 0,
      gamesWon: s._sum.gamesWon || 0,
      gamesPlayed: s._sum.gamesPlayed || 0
    }));
  },

  // Game Session operations
  async createGameSession(data: {
    groupId: string;
    gameType: 'tebakkata' | 'caklontong' | 'tebakgambar' | 'quiz';
    question: string;
    answer: string;
    hint?: string;
    imageUrl?: string;
    options?: string;
    createdBy: string;
    durationMinutes?: number;
  }) {
    const duration = data.durationMinutes || 5;
    const expiresAt = new Date(Date.now() + duration * 60 * 1000);

    // Deactivate any existing active session for this group and game type
    await prisma.gameSession.updateMany({
      where: {
        groupId: data.groupId,
        gameType: data.gameType,
        isActive: true
      },
      data: { isActive: false }
    });

    return prisma.gameSession.create({
      data: {
        groupId: data.groupId,
        gameType: data.gameType,
        question: data.question,
        answer: data.answer,
        hint: data.hint,
        imageUrl: data.imageUrl,
        options: data.options,
        createdBy: data.createdBy,
        expiresAt
      }
    });
  },

  async getActiveGameSession(groupId: string, gameType?: 'tebakkata' | 'caklontong' | 'tebakgambar' | 'quiz') {
    const where: any = {
      groupId,
      isActive: true,
      expiresAt: { gt: new Date() }
    };

    if (gameType) {
      where.gameType = gameType;
    }

    return prisma.gameSession.findFirst({
      where,
      orderBy: { createdAt: 'desc' }
    });
  },

  async endGameSession(sessionId: string) {
    return prisma.gameSession.update({
      where: { id: sessionId },
      data: { isActive: false }
    });
  },

  async cleanExpiredSessions() {
    return prisma.gameSession.updateMany({
      where: {
        isActive: true,
        expiresAt: { lt: new Date() }
      },
      data: { isActive: false }
    });
  },

  // Statistics
  async getStats() {
    const [totalContacts, totalChats, totalCommands, todayChats] = await Promise.all([
      prisma.contact.count(),
      prisma.chatLog.count(),
      prisma.commandLog.count(),
      prisma.chatLog.count({
        where: {
          createdAt: {
            gte: new Date(new Date().setHours(0, 0, 0, 0))
          }
        }
      })
    ]);

    return {
      totalContacts,
      totalChats,
      totalCommands,
      todayChats
    };
  },

  async getGameStats() {
    const [totalGamesPlayed, totalGamesWon, activeSessions] = await Promise.all([
      prisma.gameScore.aggregate({
        _sum: { gamesPlayed: true }
      }),
      prisma.gameScore.aggregate({
        _sum: { gamesWon: true }
      }),
      prisma.gameSession.count({
        where: {
          isActive: true,
          expiresAt: { gt: new Date() }
        }
      })
    ]);

    return {
      totalGamesPlayed: totalGamesPlayed._sum.gamesPlayed || 0,
      totalGamesWon: totalGamesWon._sum.gamesWon || 0,
      activeSessions
    };
  },

  // ==================== BACKUP & RESTORE OPERATIONS ====================

  // Create full backup of all data
  async createBackup() {
    const timestamp = new Date().toISOString();
    
    // Get all data
    const [contacts, chatHistories, chatLogs, settings, groupMembers, commandLogs, gameScores] = await Promise.all([
      prisma.contact.findMany(),
      prisma.chatHistory.findMany(),
      prisma.chatLog.findMany(),
      prisma.botSetting.findMany(),
      prisma.groupMember.findMany(),
      prisma.commandLog.findMany(),
      prisma.gameScore.findMany()
    ]);

    const backup = {
      version: '1.0',
      timestamp,
      appName: 'Madda Ai',
      data: {
        contacts,
        chatHistories,
        chatLogs,
        settings,
        groupMembers,
        commandLogs,
        gameScores
      },
      stats: {
        totalContacts: contacts.length,
        totalChatHistories: chatHistories.length,
        totalChatLogs: chatLogs.length,
        totalSettings: settings.length,
        totalGroupMembers: groupMembers.length,
        totalCommandLogs: commandLogs.length,
        totalGameScores: gameScores.length
      }
    };

    return backup;
  },

  // Restore data from backup
  async restoreBackup(backupData: {
    version: string;
    timestamp: string;
    appName: string;
    data: {
      contacts: any[];
      chatHistories: any[];
      chatLogs: any[];
      settings: any[];
      groupMembers: any[];
      commandLogs: any[];
      gameScores: any[];
    };
  }) {
    const { data } = backupData;
    
    try {
      // Clear existing data (in correct order due to relations)
      await prisma.gameScore.deleteMany();
      await prisma.chatHistory.deleteMany();
      await prisma.chatLog.deleteMany();
      await prisma.commandLog.deleteMany();
      await prisma.groupMember.deleteMany();
      await prisma.botSetting.deleteMany();
      await prisma.contact.deleteMany();

      // Restore contacts first
      if (data.contacts?.length > 0) {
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
      }

      // Restore chat histories
      if (data.chatHistories?.length > 0) {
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
      }

      // Restore chat logs
      if (data.chatLogs?.length > 0) {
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
      }

      // Restore settings
      if (data.settings?.length > 0) {
        for (const setting of data.settings) {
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
      }

      // Restore group members
      if (data.groupMembers?.length > 0) {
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
      }

      // Restore command logs
      if (data.commandLogs?.length > 0) {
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
      }

      // Restore game scores
      if (data.gameScores?.length > 0) {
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
      }

      return {
        success: true,
        message: 'Backup restored successfully',
        stats: {
          contacts: data.contacts?.length || 0,
          chatHistories: data.chatHistories?.length || 0,
          chatLogs: data.chatLogs?.length || 0,
          settings: data.settings?.length || 0,
          groupMembers: data.groupMembers?.length || 0,
          commandLogs: data.commandLogs?.length || 0,
          gameScores: data.gameScores?.length || 0
        }
      };
    } catch (error: any) {
      console.error('Restore error:', error);
      return {
        success: false,
        message: error.message || 'Failed to restore backup',
        stats: null
      };
    }
  },

  // Get backup history (stored in settings)
  async getBackupHistory() {
    const historySetting = await prisma.botSetting.findUnique({
      where: { key: 'backup_history' }
    });
    
    if (historySetting) {
      try {
        return JSON.parse(historySetting.value);
      } catch {
        return [];
      }
    }
    return [];
  },

  // Save backup metadata to history
  async saveBackupMetadata(backupInfo: { timestamp: string; filename: string; stats: any }) {
    const history = await this.getBackupHistory();
    history.unshift(backupInfo);
    
    // Keep only last 10 backup records
    const trimmedHistory = history.slice(0, 10);
    
    await prisma.botSetting.upsert({
      where: { key: 'backup_history' },
      update: { value: JSON.stringify(trimmedHistory) },
      create: { key: 'backup_history', value: JSON.stringify(trimmedHistory) }
    });
    
    return trimmedHistory;
  },

  // Clear all data (factory reset)
  async clearAllData() {
    try {
      await prisma.gameScore.deleteMany();
      await prisma.chatHistory.deleteMany();
      await prisma.chatLog.deleteMany();
      await prisma.commandLog.deleteMany();
      await prisma.groupMember.deleteMany();
      await prisma.botSetting.deleteMany();
      await prisma.contact.deleteMany();
      
      return { success: true, message: 'All data cleared successfully' };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};
