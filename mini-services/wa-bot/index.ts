import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { WhatsAppBot } from './bot.js';
import { dbOperations } from './lib/db.js';
import { backupService } from './lib/backup-service.js';

// Configuration
const PORT = 3003;

// Create HTTP server and Socket.IO
const httpServer = createServer();
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: '*', // Allow all origins for development
    methods: ['GET', 'POST']
  }
});

// Initialize bot
let bot: WhatsAppBot;

// Socket.IO connection handler
io.on('connection', async (socket) => {
  console.log('📱 Dashboard connected:', socket.id);

  // Send current bot state
  if (bot) {
    socket.emit('bot:status', bot.getState());
    
    // Send QR code if available
    const qr = bot.getQRCode();
    if (qr) {
      socket.emit('bot:qr', qr);
    }
  }

  // Send initial stats
  try {
    const stats = await dbOperations.getStats();
    socket.emit('stats:update', stats);
    
    const recentChats = await dbOperations.getChatLogs(50);
    socket.emit('chats:recent', recentChats);
    
    const contacts = await dbOperations.getAllContacts();
    socket.emit('contacts:list', contacts);
    
    const commandStats = await dbOperations.getCommandStats();
    socket.emit('commands:stats', commandStats);
    
    const settings = await dbOperations.getAllSettings();
    socket.emit('settings:list', settings);
    
    // Send backup list
    const backups = backupService.listBackups();
    socket.emit('backup:list', backups);
  } catch (error) {
    console.error('Error sending initial data:', error);
  }

  // Handle bot connect request (start WhatsApp connection)
  socket.on('bot:connect', async () => {
    console.log('🔌 Bot connect request received...');
    try {
      await bot.connect();
      socket.emit('bot:connected', { success: true, message: 'Bot connecting to WhatsApp...' });
    } catch (error: any) {
      socket.emit('bot:error', { message: error.message });
    }
  });

  // Handle bot disconnect request (stop WhatsApp connection)
  socket.on('bot:disconnect', async () => {
    console.log('🔌 Bot disconnect request received...');
    try {
      await bot.disconnect();
      socket.emit('bot:disconnected', { success: true, message: 'Bot disconnected from WhatsApp' });
    } catch (error: any) {
      socket.emit('bot:error', { message: error.message });
    }
  });

  // Handle bot restart request
  socket.on('bot:restart', async () => {
    console.log('🔄 Restarting bot...');
    try {
      await bot.restart();
      socket.emit('bot:restarted', { success: true });
    } catch (error: any) {
      socket.emit('bot:error', { message: error.message });
    }
  });

  // Handle get stats request
  socket.on('stats:get', async () => {
    try {
      const stats = await dbOperations.getStats();
      socket.emit('stats:update', stats);
    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  // Handle get contacts request
  socket.on('contacts:get', async () => {
    try {
      const contacts = await dbOperations.getAllContacts();
      socket.emit('contacts:list', contacts);
    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  // Handle get chat logs request
  socket.on('chats:get', async (limit: number = 100) => {
    try {
      const chats = await dbOperations.getChatLogs(limit);
      socket.emit('chats:recent', chats);
    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  // Handle get command stats request
  socket.on('commands:get', async () => {
    try {
      const stats = await dbOperations.getCommandStats();
      socket.emit('commands:stats', stats);
    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  // Handle get settings request
  socket.on('settings:get', async () => {
    try {
      const settings = await dbOperations.getAllSettings();
      socket.emit('settings:list', settings);
    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  // Handle update setting request
  socket.on('settings:update', async (data: { key: string; value: string }) => {
    try {
      await dbOperations.setSetting(data.key, data.value);
      const settings = await dbOperations.getAllSettings();
      io.emit('settings:list', settings);
    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  // ==================== BACKUP & RESTORE EVENTS ====================

  // Handle create backup request
  socket.on('backup:create', async () => {
    try {
      console.log('📦 Creating backup request received...');
      const result = await backupService.createBackup();
      
      if (result.success) {
        const backups = backupService.listBackups();
        io.emit('backup:list', backups);
        socket.emit('backup:created', {
          success: true,
          filename: result.filename,
          message: 'Backup created successfully!'
        });
        console.log('✅ Backup created:', result.filename);
      } else {
        socket.emit('backup:error', { message: result.error || 'Failed to create backup' });
      }
    } catch (error: any) {
      console.error('❌ Backup error:', error);
      socket.emit('backup:error', { message: error.message });
    }
  });

  // Handle download backup request
  socket.on('backup:download', (filename: string) => {
    try {
      console.log('📥 Download backup request:', filename);
      const base64 = backupService.getBackupBase64(filename);
      
      if (base64) {
        socket.emit('backup:downloaded', {
          success: true,
          filename,
          data: base64
        });
      } else {
        socket.emit('backup:error', { message: 'Backup file not found' });
      }
    } catch (error: any) {
      console.error('❌ Download error:', error);
      socket.emit('backup:error', { message: error.message });
    }
  });

  // Handle restore backup request
  socket.on('backup:restore', async (backupData: any) => {
    try {
      console.log('📥 Restoring backup...');
      
      // Validate backup data
      const validation = backupService.validateBackup(backupData);
      if (!validation.valid) {
        throw new Error(validation.error);
      }
      
      const result = await backupService.restoreBackup(backupData);
      
      if (result.success) {
        socket.emit('backup:restored', {
          success: true,
          message: result.message
        });
        
        // Send updated stats
        const stats = await dbOperations.getStats();
        io.emit('stats:update', stats);
        
        const contacts = await dbOperations.getAllContacts();
        io.emit('contacts:list', contacts);
        
        console.log('✅ Backup restored');
      } else {
        throw new Error(result.error);
      }
    } catch (error: any) {
      console.error('❌ Restore error:', error);
      socket.emit('backup:error', { message: error.message });
    }
  });

  // Handle get backup list request
  socket.on('backup:get', () => {
    try {
      const backups = backupService.listBackups();
      socket.emit('backup:list', backups);
    } catch (error: any) {
      socket.emit('backup:error', { message: error.message });
    }
  });

  // Handle delete backup request
  socket.on('backup:delete', (filename: string) => {
    try {
      const success = backupService.deleteBackup(filename);
      if (success) {
        const backups = backupService.listBackups();
        io.emit('backup:list', backups);
        socket.emit('backup:deleted', { success: true, filename });
      } else {
        socket.emit('backup:error', { message: 'Failed to delete backup' });
      }
    } catch (error: any) {
      socket.emit('backup:error', { message: error.message });
    }
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    console.log('📱 Dashboard disconnected:', socket.id);
  });
});

// Start server
async function start() {
  try {
    console.log('🚀 Starting Madda Ai Bot Service...');
    console.log(`📡 Port: ${PORT}`);

    // Initialize bot
    bot = new WhatsAppBot(io);

    // Start HTTP server
    await new Promise<void>((resolve) => {
      httpServer.listen(PORT, () => {
        console.log(`✅ Socket.IO server listening on port ${PORT}`);
        resolve();
      });
    });

    // Initialize WhatsApp bot
    await bot.initialize();

    console.log('✅ Madda Ai Bot Service started successfully!');
  } catch (error) {
    console.error('❌ Failed to start Madda Ai Bot Service:', error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down...');
  await bot?.disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Shutting down...');
  await bot?.disconnect();
  process.exit(0);
});

// Start the service
start();
