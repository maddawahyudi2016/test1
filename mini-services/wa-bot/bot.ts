import whatsapp, { Client, Message, GroupMetadata } from 'whatsapp-web.js';
import qrcode from 'qrcode-terminal';
import { Server as SocketIOServer } from 'socket.io';
import { aiService } from './lib/ai-service.js';
import { dbOperations } from './lib/db.js';
import { imageManager } from './lib/image-manager.js';
import { handleCommand, handleGameAnswer, COMMANDS } from './handlers/commands.js';
import { cleanupExpiredGames, clearAnsweredSessionsCache } from './lib/game-service.js';

const { LocalAuth } = whatsapp;

// Types
interface BotState {
  status: 'disconnected' | 'connecting' | 'connected' | 'ready';
  qrCode: string | null;
  phoneNumber: string | null;
  lastActivity: Date | null;
}

class WhatsAppBot {
  private client: Client | null = null;
  private io: SocketIOServer;
  private state: BotState = {
    status: 'disconnected',
    qrCode: null,
    phoneNumber: null,
    lastActivity: null
  };
  private cleanupInterval: Timer | null = null;

  constructor(io: SocketIOServer) {
    this.io = io;
  }

  async initialize() {
    console.log('🚀 Initializing WhatsApp Bot...');

    // Initialize AI service
    await aiService.init();

    // Initialize image manager and generate ajakan images
    console.log('🖼️ Initializing Image Manager...');
    await imageManager.init();
    
    // Generate ajakan images if not ready
    if (!imageManager.areAjakanImagesReady()) {
      console.log('🎨 Generating ajakan images (this may take a few minutes)...');
      await imageManager.generateAjakanImages();
    } else {
      console.log('✅ Ajakan images already ready');
    }

    // Show image stats
    const imageStats = imageManager.getStats();
    console.log(`📊 Image Stats: ${imageStats.gameImages} game images, Ajakan ready: ${imageStats.ajakanReady}`);

    // Initialize WhatsApp client
    this.client = new Client({
      authStrategy: new LocalAuth({
        dataPath: './wa-session'
      }),
      puppeteer: {
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu'
        ]
      }
    });

    this.setupEventHandlers();
    
    // Start cleanup interval for expired games (every 30 seconds)
    this.cleanupInterval = setInterval(async () => {
      await cleanupExpiredGames();
      clearAnsweredSessionsCache();
    }, 30000);
    
    await this.client.initialize();
  }

  private setupEventHandlers() {
    if (!this.client) return;

    // QR Code event
    this.client.on('qr', (qr: string) => {
      console.log('\n📱 QR Code received! Scan with WhatsApp:\n');
      qrcode.generate(qr, { small: true });
      
      this.state.qrCode = qr;
      this.state.status = 'connecting';
      
      // Emit QR to dashboard
      this.io.emit('bot:qr', qr);
      this.io.emit('bot:status', this.state);
    });

    // Ready event
    this.client.on('ready', async () => {
      console.log('✅ WhatsApp Bot is ready!');
      
      this.state.status = 'ready';
      this.state.qrCode = null;
      this.state.phoneNumber = this.client?.info?.wid?.user || null;
      this.state.lastActivity = new Date();
      
      // Emit to dashboard
      this.io.emit('bot:ready', {
        phoneNumber: this.state.phoneNumber
      });
      this.io.emit('bot:status', this.state);
      
      // Save bot settings
      await dbOperations.setSetting('bot_phone', this.state.phoneNumber || '', 'Bot phone number');
    });

    // Authenticated event
    this.client.on('authenticated', () => {
      console.log('🔐 WhatsApp authenticated!');
      this.state.status = 'connected';
      this.io.emit('bot:status', this.state);
    });

    // Auth failure event
    this.client.on('auth_failure', (msg: string) => {
      console.error('❌ Auth failure:', msg);
      this.state.status = 'disconnected';
      this.io.emit('bot:error', { message: 'Authentication failed' });
      this.io.emit('bot:status', this.state);
    });

    // Disconnected event
    this.client.on('disconnected', (reason: string) => {
      console.log('📴 WhatsApp disconnected:', reason);
      this.state.status = 'disconnected';
      this.state.qrCode = null;
      this.state.phoneNumber = null;
      this.io.emit('bot:disconnected', { reason });
      this.io.emit('bot:status', this.state);
    });

    // Message received event
    this.client.on('message', async (message: Message) => {
      await this.handleMessage(message);
    });

    // Message create event (for messages we send)
    this.client.on('message_create', async (message: Message) => {
      if (message.fromMe) {
        // Log our sent message if needed
      }
    });
  }

  private async handleMessage(message: Message) {
    try {
      // Skip if message is from us or is a status message
      if (message.fromMe || message.isStatus) return;

      const chat = await message.getChat();
      const contact = await message.getContact();
      const body = message.body.trim();

      // Get contact info
      const senderNumber = contact.id.user;
      const senderName = contact.pushname || contact.name || senderNumber;
      const isGroup = chat.isGroup;

      // Save/update contact
      const savedContact = await dbOperations.upsertContact(
        senderNumber,
        contact.name || undefined,
        contact.pushname || undefined,
        isGroup,
        await contact.getProfilePicUrl().catch(() => null) || undefined
      );

      // Get group info if group chat
      let groupMetadata: GroupMetadata | undefined;
      let groupName: string | undefined;
      
      if (isGroup) {
        groupMetadata = await chat.getMetadata();
        groupName = chat.name || 'Unknown Group';
        
        // Save group members
        if (groupMetadata) {
          for (const participant of groupMetadata.participants) {
            await dbOperations.upsertGroupMember(
              chat.id._serialized,
              participant.id._serialized,
              participant.id.user,
              undefined,
              participant.isAdmin || participant.isSuperAdmin
            );
          }
        }
      }

      // Update state
      this.state.lastActivity = new Date();
      this.io.emit('bot:activity', {
        type: 'message',
        sender: senderName,
        chat: isGroup ? groupName : 'Private',
        message: body.substring(0, 50) + (body.length > 50 ? '...' : '')
      });

      let response: string | null = null;
      let imageBase64: string | undefined;
      let command: string | undefined;
      let mentions: string[] = [];

      // Handle group messages
      if (isGroup) {
        // Handle commands with prefix
        if (body.startsWith('.')) {
          const parts = body.slice(1).split(' ');
          const cmd = parts[0].toLowerCase();
          const args = parts.slice(1);

          // Get mentioned users
          const mentionedIds = message.mentionedIds || [];

          const result = await handleCommand(cmd, args, {
            message,
            body,
            senderId: contact.id._serialized,
            senderNumber,
            senderName,
            chatId: chat.id._serialized,
            isGroup,
            groupName,
            groupMetadata,
            mentionedIds
          });

          if (result) {
            response = result.response;
            imageBase64 = result.imageBase64;
            command = result.command;
            
            // Handle mentions
            if (result.mentions && result.mentions.length > 0) {
              mentions = result.mentions;
            } else if (mentionedIds.length > 0) {
              mentions = mentionedIds;
            }
          }
        } else {
          // Check if this is a game answer (message without prefix in group)
          const gameResult = await handleGameAnswer(
            chat.id._serialized,
            senderNumber,
            senderName,
            body
          );
          
          // Only respond if it was a valid game answer attempt
          if (gameResult.wasGameAnswer && gameResult.response) {
            response = gameResult.response;
            command = 'game_answer';
          }
          // If gameEnded but no response, it means someone else already answered correctly
          // Don't send any response in that case
        }
      }
      // Handle private messages (auto-reply with AI)
      else if (!isGroup) {
        // Auto-reply with AI
        const aiResponse = await aiService.generateResponse(
          body,
          savedContact.id,
          senderName,
          'private'
        );
        response = aiResponse.text;
        command = 'ai_auto';
      }

      // Send response
      if (response) {
        if (imageBase64) {
          // Send image with caption
          const media = new whatsapp.MessageMedia(
            'image/png',
            imageBase64,
            'image.png'
          );
          await this.client!.sendMessage(chat.id._serialized, media, {
            caption: response,
            mentions: mentions.length > 0 ? mentions.map(m => ({ id: m } as any)) : undefined
          });
        } else {
          await this.client!.sendMessage(chat.id._serialized, response, {
            mentions: mentions.length > 0 ? mentions.map(m => ({ id: m } as any)) : undefined
          });
        }

        // Log chat
        await dbOperations.addChatLog({
          chatId: chat.id._serialized,
          chatType: isGroup ? 'group' : 'private',
          senderNumber,
          senderName,
          message: body,
          response,
          command,
          status: 'success',
          groupName,
          contactId: savedContact.id
        });

        // Emit to dashboard
        this.io.emit('chat:new', {
          chatId: chat.id._serialized,
          chatType: isGroup ? 'group' : 'private',
          senderNumber,
          senderName,
          message: body,
          response,
          command,
          groupName,
          timestamp: new Date()
        });
      }
    } catch (error: any) {
      console.error('Error handling message:', error);
      
      // Log error
      await dbOperations.addChatLog({
        chatId: message.from || 'unknown',
        chatType: 'private',
        senderNumber: '',
        senderName: '',
        message: message.body,
        status: 'error',
        errorMessage: error.message
      });
    }
  }

  // Get bot state
  getState(): BotState {
    return this.state;
  }

  // Get QR code
  getQRCode(): string | null {
    return this.state.qrCode;
  }

  // Disconnect bot
  async disconnect() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    if (this.client) {
      try {
        await this.client.destroy();
      } catch (error) {
        console.error('Error destroying client:', error);
      }
      this.client = null;
      this.state = {
        status: 'disconnected',
        qrCode: null,
        phoneNumber: null,
        lastActivity: null
      };
      this.io.emit('bot:status', this.state);
    }
  }

  // Connect bot (start WhatsApp connection)
  async connect() {
    if (this.client) {
      // Already have a client, check if it's ready
      console.log('📱 Bot client already exists, current status:', this.state.status);
      return;
    }
    console.log('🔌 Starting new WhatsApp connection...');
    await this.initialize();
  }

  // Restart bot
  async restart() {
    await this.disconnect();
    await this.initialize();
  }
}

// Export
export { WhatsAppBot };
export type { BotState };
