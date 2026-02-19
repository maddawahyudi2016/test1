'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { 
  MessageSquare, Users, BarChart3, Settings, Bot, 
  Wifi, WifiOff, RefreshCw, Phone, Clock, CheckCircle2,
  AlertCircle, Zap, Activity, Send, Search, Sparkles,
  Coffee, Utensils, Heart, Laugh, Quote, BookOpen,
  Download, Upload, Trash2, Database, HardDrive,
  Play, Square, Loader2
} from 'lucide-react';

// Types
interface BotState {
  status: 'disconnected' | 'connecting' | 'connected' | 'ready';
  qrCode: string | null;
  phoneNumber: string | null;
  lastActivity: Date | null;
}

interface Stats {
  totalContacts: number;
  totalChats: number;
  totalCommands: number;
  todayChats: number;
}

interface Contact {
  id: string;
  phoneNumber: string;
  name: string | null;
  pushname: string | null;
  isGroup: boolean;
  profilePicUrl: string | null;
  lastSeen: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface ChatLog {
  id: string;
  chatId: string;
  chatType: string;
  groupName: string | null;
  senderNumber: string | null;
  senderName: string | null;
  message: string;
  response: string | null;
  command: string | null;
  status: string;
  errorMessage: string | null;
  createdAt: Date;
  contact?: Contact | null;
}

interface CommandStat {
  command: string;
  count: number;
}

interface BotSetting {
  id: string;
  key: string;
  value: string;
  description: string | null;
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

export default function Dashboard() {
  // Socket ref instead of state
  const socketRef = useRef<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  
  // Bot state
  const [botState, setBotState] = useState<BotState>({
    status: 'disconnected',
    qrCode: null,
    phoneNumber: null,
    lastActivity: null
  });
  
  // Data states
  const [stats, setStats] = useState<Stats>({
    totalContacts: 0,
    totalChats: 0,
    totalCommands: 0,
    todayChats: 0
  });
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [chatLogs, setChatLogs] = useState<ChatLog[]>([]);
  const [commandStats, setCommandStats] = useState<CommandStat[]>([]);
  const [settings, setSettings] = useState<BotSetting[]>([]);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupMessage, setBackupMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  
  // UI states
  const [activeTab, setActiveTab] = useState('overview');
  const [isLoading, setIsLoading] = useState(true);
  const [searchContact, setSearchContact] = useState('');
  const [searchChat, setSearchChat] = useState('');
  
  // Bot service state
  const [botServiceRunning, setBotServiceRunning] = useState(false);
  const [botServiceLoading, setBotServiceLoading] = useState(false);

  // Initialize socket connection
  useEffect(() => {
    const newSocket = io('/?XTransformPort=3003', {
      transports: ['websocket', 'polling']
    });

    newSocket.on('connect', () => {
      console.log('Connected to bot service');
      setIsConnected(true);
      setBotServiceRunning(true);
    });

    newSocket.on('disconnect', () => {
      console.log('Disconnected from bot service');
      setIsConnected(false);
      setBotServiceRunning(false);
    });

    // Bot events
    newSocket.on('bot:status', (state: BotState) => {
      setBotState(state);
    });

    newSocket.on('bot:qr', (qr: string) => {
      setBotState(prev => ({ ...prev, qrCode: qr, status: 'connecting' }));
    });

    newSocket.on('bot:ready', (data: { phoneNumber: string }) => {
      setBotState(prev => ({
        ...prev,
        status: 'ready',
        phoneNumber: data.phoneNumber,
        qrCode: null
      }));
    });

    newSocket.on('bot:disconnected', () => {
      setBotState({
        status: 'disconnected',
        qrCode: null,
        phoneNumber: null,
        lastActivity: null
      });
    });

    newSocket.on('bot:activity', () => {
      setBotState(prev => ({ ...prev, lastActivity: new Date() }));
    });

    // Data events
    newSocket.on('stats:update', (newStats: Stats) => {
      setStats(newStats);
      setIsLoading(false);
    });

    newSocket.on('contacts:list', (list: Contact[]) => {
      setContacts(list);
    });

    newSocket.on('chats:recent', (logs: ChatLog[]) => {
      setChatLogs(logs);
    });

    newSocket.on('chat:new', (chat: ChatLog) => {
      setChatLogs(prev => [chat, ...prev].slice(0, 100));
      setStats(prev => ({
        ...prev,
        totalChats: prev.totalChats + 1,
        todayChats: prev.todayChats + 1
      }));
    });

    newSocket.on('commands:stats', (stats: CommandStat[]) => {
      setCommandStats(stats);
    });

    newSocket.on('settings:list', (list: BotSetting[]) => {
      setSettings(list);
    });

    // Backup events
    newSocket.on('backup:list', (list: BackupInfo[]) => {
      setBackups(list);
    });

    newSocket.on('backup:created', (data: { success: boolean; filename?: string; message?: string }) => {
      setBackupLoading(false);
      if (data.success) {
        setBackupMessage({ type: 'success', text: data.message || 'Backup created successfully!' });
      } else {
        setBackupMessage({ type: 'error', text: data.message || 'Failed to create backup' });
      }
    });

    newSocket.on('backup:restored', (data: { success: boolean; message?: string }) => {
      setBackupLoading(false);
      if (data.success) {
        setBackupMessage({ type: 'success', text: data.message || 'Backup restored successfully!' });
      } else {
        setBackupMessage({ type: 'error', text: data.message || 'Failed to restore backup' });
      }
    });

    newSocket.on('backup:downloaded', (data: { success: boolean; filename?: string; data?: string }) => {
      if (data.success && data.data && data.filename) {
        // Create download link
        const link = document.createElement('a');
        link.href = `data:application/json;base64,${data.data}`;
        link.download = data.filename;
        link.click();
      }
    });

    newSocket.on('backup:deleted', (data: { success: boolean; filename: string }) => {
      if (data.success) {
        setBackupMessage({ type: 'success', text: `Backup ${data.filename} deleted` });
      }
    });

    newSocket.on('backup:error', (data: { message: string }) => {
      setBackupLoading(false);
      setBackupMessage({ type: 'error', text: data.message });
    });

    // Store in ref
    socketRef.current = newSocket;

    return () => {
      newSocket.disconnect();
    };
  }, []);

  // Request data when connected
  useEffect(() => {
    if (socketRef.current && isConnected) {
      socketRef.current.emit('stats:get');
      socketRef.current.emit('contacts:get');
      socketRef.current.emit('chats:get', 100);
      socketRef.current.emit('commands:get');
      socketRef.current.emit('settings:get');
      socketRef.current.emit('backup:get');
    }
  }, [isConnected]);

  // Check bot service status periodically
  useEffect(() => {
    const checkBotStatus = async () => {
      try {
        const res = await fetch('/api/bot/status');
        const data = await res.json();
        setBotServiceRunning(data.running);
      } catch (error) {
        console.error('Failed to check bot status:', error);
        setBotServiceRunning(false);
      }
    };

    // Check immediately
    checkBotStatus();

    // Check every 5 seconds
    const interval = setInterval(checkBotStatus, 5000);

    return () => clearInterval(interval);
  }, []);

  // Handle start bot service
  const handleStartBot = useCallback(async () => {
    setBotServiceLoading(true);
    try {
      const res = await fetch('/api/bot/start', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setBotServiceRunning(true);
        // Wait for socket to reconnect
        setTimeout(() => {
          if (socketRef.current) {
            socketRef.current.connect();
          }
        }, 2000);
      } else {
        console.error('Failed to start bot:', data.error || data.message);
        alert(data.error || data.message || 'Failed to start bot');
      }
    } catch (error) {
      console.error('Failed to start bot:', error);
      alert('Failed to start bot. Please check if bot service is running.');
    } finally {
      setBotServiceLoading(false);
    }
  }, []);

  // Handle stop bot service
  const handleStopBot = useCallback(async () => {
    setBotServiceLoading(true);
    try {
      const res = await fetch('/api/bot/stop', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setBotServiceRunning(false);
        setIsConnected(false);
        setBotState({
          status: 'disconnected',
          qrCode: null,
          phoneNumber: null,
          lastActivity: null
        });
      } else {
        console.error('Failed to stop bot:', data.error || data.message);
      }
    } catch (error) {
      console.error('Failed to stop bot:', error);
    } finally {
      setBotServiceLoading(false);
    }
  }, []);

  // Handle restart bot
  const handleRestartBot = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.emit('bot:restart');
    }
  }, []);

  // Handle settings update
  const handleSettingUpdate = useCallback((key: string, value: string) => {
    if (socketRef.current) {
      socketRef.current.emit('settings:update', { key, value });
    }
  }, []);

  // Filter contacts
  const filteredContacts = contacts.filter(contact => {
    const search = searchContact.toLowerCase();
    return (
      contact.phoneNumber.toLowerCase().includes(search) ||
      (contact.name && contact.name.toLowerCase().includes(search)) ||
      (contact.pushname && contact.pushname.toLowerCase().includes(search))
    );
  });

  // Filter chats
  const filteredChats = chatLogs.filter(chat => {
    const search = searchChat.toLowerCase();
    return (
      chat.message.toLowerCase().includes(search) ||
      (chat.senderName && chat.senderName.toLowerCase().includes(search)) ||
      (chat.senderNumber && chat.senderNumber.toLowerCase().includes(search)) ||
      (chat.command && chat.command.toLowerCase().includes(search))
    );
  });

  // Status badge
  const getStatusBadge = () => {
    switch (botState.status) {
      case 'ready':
        return <Badge className="bg-emerald-500 hover:bg-emerald-600"><CheckCircle2 className="w-3 h-3 mr-1" /> Ready</Badge>;
      case 'connected':
        return <Badge className="bg-teal-500 hover:bg-teal-600"><Wifi className="w-3 h-3 mr-1" /> Connected</Badge>;
      case 'connecting':
        return <Badge className="bg-amber-500 hover:bg-amber-600"><RefreshCw className="w-3 h-3 mr-1 animate-spin" /> Connecting</Badge>;
      default:
        return <Badge variant="destructive"><WifiOff className="w-3 h-3 mr-1" /> Disconnected</Badge>;
    }
  };

  // Command icons mapping
  const getCommandIcon = (cmd: string) => {
    const icons: Record<string, React.ReactNode> = {
      '.menu': <BookOpen className="w-4 h-4" />,
      '.help': <AlertCircle className="w-4 h-4" />,
      '.pantun': <Sparkles className="w-4 h-4" />,
      '.puisi': <BookOpen className="w-4 h-4" />,
      '.gobalin': <Heart className="w-4 h-4" />,
      '.joke': <Laugh className="w-4 h-4" />,
      '.motivasi': <Zap className="w-4 h-4" />,
      '.quote': <Quote className="w-4 h-4" />,
      '.ngopi': <Coffee className="w-4 h-4" />,
      '.mangan': <Utensils className="w-4 h-4" />,
      '.nyusu': <Coffee className="w-4 h-4" />,
      '.makan': <Utensils className="w-4 h-4" />,
      '.madang': <Utensils className="w-4 h-4" />,
      '.ai': <Bot className="w-4 h-4" />,
    };
    return icons[cmd] || <Sparkles className="w-4 h-4" />;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/20 flex flex-col">
      {/* Header */}
      <header className="border-b bg-card/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="relative">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/20">
                  <Bot className="w-7 h-7 text-white" />
                </div>
                {botState.status === 'ready' && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-500 rounded-full border-2 border-background animate-pulse" />
                )}
              </div>
              <div>
                <h1 className="text-2xl font-bold bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent">
                  Madda Ai - Dashboard
                </h1>
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  {getStatusBadge()}
                  {botState.phoneNumber && (
                    <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-muted">
                      <Phone className="w-3 h-3" />
                      {botState.phoneNumber}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-sm px-3 py-1.5 rounded-full bg-muted/50">
                <span className={`w-2 h-2 rounded-full ${botServiceRunning ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                <span className="text-muted-foreground">{botServiceRunning ? 'Service Running' : 'Service Stopped'}</span>
              </div>
              
              {/* Start/Stop Button */}
              {!botServiceRunning ? (
                <Button 
                  variant="default" 
                  size="sm" 
                  onClick={handleStartBot}
                  disabled={botServiceLoading}
                  className="bg-emerald-500 hover:bg-emerald-600"
                >
                  {botServiceLoading ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4 mr-2" />
                  )}
                  Start Bot
                </Button>
              ) : (
                <Button 
                  variant="destructive" 
                  size="sm" 
                  onClick={handleStopBot}
                  disabled={botServiceLoading}
                >
                  {botServiceLoading ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Square className="w-4 h-4 mr-2" />
                  )}
                  Stop Bot
                </Button>
              )}
              
              {/* Restart Button - only show when bot is running */}
              {botServiceRunning && (
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={handleRestartBot}
                  className="border-emerald-500/30 hover:bg-emerald-500/10 hover:text-emerald-600"
                >
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Restart
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 container mx-auto px-4 py-6">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="mb-6 bg-muted/50 p-1">
            <TabsTrigger value="overview" className="flex items-center gap-2 data-[state=active]:bg-emerald-500 data-[state=active]:text-white">
              <Activity className="w-4 h-4" />
              Overview
            </TabsTrigger>
            <TabsTrigger value="contacts" className="flex items-center gap-2 data-[state=active]:bg-emerald-500 data-[state=active]:text-white">
              <Users className="w-4 h-4" />
              Contacts
            </TabsTrigger>
            <TabsTrigger value="chats" className="flex items-center gap-2 data-[state=active]:bg-emerald-500 data-[state=active]:text-white">
              <MessageSquare className="w-4 h-4" />
              Chat Logs
            </TabsTrigger>
            <TabsTrigger value="commands" className="flex items-center gap-2 data-[state=active]:bg-emerald-500 data-[state=active]:text-white">
              <BarChart3 className="w-4 h-4" />
              Commands
            </TabsTrigger>
            <TabsTrigger value="settings" className="flex items-center gap-2 data-[state=active]:bg-emerald-500 data-[state=active]:text-white">
              <Settings className="w-4 h-4" />
              Settings
            </TabsTrigger>
            <TabsTrigger value="backup" className="flex items-center gap-2 data-[state=active]:bg-emerald-500 data-[state=active]:text-white">
              <Database className="w-4 h-4" />
              Backup
            </TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-6">
            {/* Stats Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Card className="border-0 shadow-lg shadow-emerald-500/5 bg-gradient-to-br from-card to-emerald-500/5">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium">Total Contacts</CardTitle>
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                    <Users className="w-4 h-4 text-emerald-600" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{stats.totalContacts}</div>
                  <p className="text-xs text-muted-foreground">Saved contacts</p>
                </CardContent>
              </Card>
              <Card className="border-0 shadow-lg shadow-teal-500/5 bg-gradient-to-br from-card to-teal-500/5">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium">Total Chats</CardTitle>
                  <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center">
                    <MessageSquare className="w-4 h-4 text-teal-600" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{stats.totalChats}</div>
                  <p className="text-xs text-muted-foreground">Messages processed</p>
                </CardContent>
              </Card>
              <Card className="border-0 shadow-lg shadow-amber-500/5 bg-gradient-to-br from-card to-amber-500/5">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium">Commands Used</CardTitle>
                  <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center">
                    <Zap className="w-4 h-4 text-amber-600" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{stats.totalCommands}</div>
                  <p className="text-xs text-muted-foreground">Commands executed</p>
                </CardContent>
              </Card>
              <Card className="border-0 shadow-lg shadow-rose-500/5 bg-gradient-to-br from-card to-rose-500/5">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium">Today&apos;s Chats</CardTitle>
                  <div className="w-8 h-8 rounded-lg bg-rose-500/10 flex items-center justify-center">
                    <Clock className="w-4 h-4 text-rose-600" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{stats.todayChats}</div>
                  <p className="text-xs text-muted-foreground">Messages today</p>
                </CardContent>
              </Card>
            </div>

            {/* QR Code Section */}
            {botState.status === 'connecting' && botState.qrCode && (
              <Card className="border-amber-500/30 bg-gradient-to-br from-amber-500/5 to-orange-500/5">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-amber-500" />
                    Scan QR Code
                  </CardTitle>
                  <CardDescription>
                    Open WhatsApp on your phone and scan this QR code to connect
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex justify-center">
                  <div className="bg-white p-4 rounded-xl shadow-lg">
                    <img 
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=256x256&data=${encodeURIComponent(botState.qrCode)}`}
                      alt="WhatsApp QR Code"
                      className="w-64 h-64"
                    />
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Bot Status Card when ready */}
            {botState.status === 'ready' && (
              <Card className="border-emerald-500/30 bg-gradient-to-br from-emerald-500/5 to-teal-500/5">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/30">
                        <CheckCircle2 className="w-8 h-8 text-white" />
                      </div>
                      <div>
                        <h3 className="text-xl font-bold text-emerald-600">Bot is Ready!</h3>
                        <p className="text-muted-foreground">Connected as {botState.phoneNumber}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-muted-foreground">Last Activity</p>
                      <p className="font-medium">
                        {botState.lastActivity ? new Date(botState.lastActivity).toLocaleString() : 'N/A'}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Recent Activity */}
            <Card className="border-0 shadow-lg">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="w-5 h-5 text-emerald-500" />
                  Recent Activity
                </CardTitle>
                <CardDescription>Latest chat logs from the bot</CardDescription>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-96">
                  {chatLogs.length === 0 ? (
                    <div className="text-center py-12">
                      <MessageSquare className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
                      <p className="text-muted-foreground">No chat logs yet. Start chatting with the bot!</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {chatLogs.slice(0, 15).map((chat) => (
                        <div 
                          key={chat.id} 
                          className="flex items-start gap-3 p-4 rounded-xl bg-muted/50 hover:bg-muted transition-colors"
                        >
                          <Avatar className="w-10 h-10 border-2 border-emerald-500/30">
                            <AvatarFallback className="bg-gradient-to-br from-emerald-500 to-teal-600 text-white">
                              {(chat.senderName || chat.senderNumber || '?')[0].toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center flex-wrap gap-2 mb-1">
                              <span className="font-medium">
                                {chat.senderName || chat.senderNumber || 'Unknown'}
                              </span>
                              {chat.command && (
                                <Badge variant="outline" className="text-xs border-emerald-500/30 text-emerald-600">
                                  {chat.command}
                                </Badge>
                              )}
                              <Badge 
                                variant={chat.chatType === 'group' ? 'default' : 'secondary'}
                                className={`text-xs ${chat.chatType === 'group' ? 'bg-teal-500 hover:bg-teal-600' : ''}`}
                              >
                                {chat.chatType}
                              </Badge>
                              <span className="text-xs text-muted-foreground ml-auto">
                                {new Date(chat.createdAt).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-sm text-muted-foreground line-clamp-2">
                              {chat.message}
                            </p>
                            {chat.response && (
                              <p className="text-sm mt-2 text-emerald-600 dark:text-emerald-400 line-clamp-2 bg-emerald-500/10 p-2 rounded-lg">
                                → {chat.response.substring(0, 150)}{chat.response.length > 150 ? '...' : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Contacts Tab */}
          <TabsContent value="contacts">
            <Card className="border-0 shadow-lg">
              <CardHeader>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Users className="w-5 h-5 text-emerald-500" />
                      Contacts
                    </CardTitle>
                    <CardDescription>All saved WhatsApp contacts ({filteredContacts.length})</CardDescription>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search contacts..."
                      value={searchContact}
                      onChange={(e) => setSearchContact(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[600px]">
                  {filteredContacts.length === 0 ? (
                    <div className="text-center py-12">
                      <Users className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
                      <p className="text-muted-foreground">No contacts found</p>
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredContacts.map((contact) => (
                        <div 
                          key={contact.id} 
                          className="flex items-center gap-3 p-4 rounded-xl bg-muted/50 hover:bg-muted transition-colors border border-transparent hover:border-emerald-500/20"
                        >
                          <Avatar className="w-12 h-12 border-2 border-emerald-500/30">
                            {contact.profilePicUrl ? (
                              <AvatarImage src={contact.profilePicUrl} />
                            ) : null}
                            <AvatarFallback className="bg-gradient-to-br from-emerald-500 to-teal-600 text-white">
                              {(contact.name || contact.pushname || contact.phoneNumber)[0].toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium truncate">
                                {contact.name || contact.pushname || 'Unknown'}
                              </span>
                              {contact.isGroup && (
                                <Badge variant="outline" className="text-xs border-teal-500/30 text-teal-600">Group</Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground truncate">{contact.phoneNumber}</p>
                            <p className="text-xs text-muted-foreground">
                              {contact.lastSeen 
                                ? `Last seen: ${new Date(contact.lastSeen).toLocaleDateString()}`
                                : 'Never seen'
                              }
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Chat Logs Tab */}
          <TabsContent value="chats">
            <Card className="border-0 shadow-lg">
              <CardHeader>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <MessageSquare className="w-5 h-5 text-emerald-500" />
                      Chat Logs
                    </CardTitle>
                    <CardDescription>All processed messages ({filteredChats.length})</CardDescription>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search chats..."
                      value={searchChat}
                      onChange={(e) => setSearchChat(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[600px]">
                  {filteredChats.length === 0 ? (
                    <div className="text-center py-12">
                      <MessageSquare className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
                      <p className="text-muted-foreground">No chat logs found</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {filteredChats.map((chat) => (
                        <div 
                          key={chat.id} 
                          className="p-4 rounded-xl border bg-card hover:shadow-md transition-shadow"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                              <Avatar className="w-8 h-8">
                                <AvatarFallback className="bg-gradient-to-br from-emerald-500 to-teal-600 text-white text-xs">
                                  {(chat.senderName || chat.senderNumber || '?')[0].toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <span className="font-medium">
                                {chat.senderName || chat.senderNumber || 'Unknown'}
                              </span>
                              {chat.command && (
                                <Badge className="bg-emerald-500 hover:bg-emerald-600 text-xs">
                                  {chat.command}
                                </Badge>
                              )}
                              <Badge 
                                variant={chat.chatType === 'group' ? 'default' : 'secondary'}
                                className={`text-xs ${chat.chatType === 'group' ? 'bg-teal-500 hover:bg-teal-600' : ''}`}
                              >
                                {chat.chatType}
                              </Badge>
                              {chat.groupName && (
                                <span className="text-xs text-muted-foreground">
                                  in {chat.groupName}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge 
                                variant={chat.status === 'success' ? 'default' : 'destructive'}
                                className={`text-xs ${chat.status === 'success' ? 'bg-emerald-500' : ''}`}
                              >
                                {chat.status}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {new Date(chat.createdAt).toLocaleString()}
                              </span>
                            </div>
                          </div>
                          <div className="space-y-2">
                            <div className="p-3 bg-muted rounded-lg text-sm">
                              <span className="text-muted-foreground">Message: </span>
                              {chat.message}
                            </div>
                            {chat.response && (
                              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-sm">
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">Response:</span>
                                <p className="mt-1 text-emerald-700 dark:text-emerald-300">{chat.response}</p>
                              </div>
                            )}
                            {chat.errorMessage && (
                              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm">
                                <span className="text-red-600 dark:text-red-400 font-medium">Error:</span>
                                <p className="mt-1 text-red-700 dark:text-red-300">{chat.errorMessage}</p>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Commands Tab */}
          <TabsContent value="commands" className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="border-0 shadow-lg">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-emerald-500" />
                    Command Statistics
                  </CardTitle>
                  <CardDescription>Most used commands</CardDescription>
                </CardHeader>
                <CardContent>
                  {commandStats.length === 0 ? (
                    <div className="text-center py-12">
                      <Zap className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
                      <p className="text-muted-foreground">No commands used yet</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {commandStats.map((stat, index) => (
                        <div 
                          key={stat.command} 
                          className="flex items-center justify-between p-4 rounded-xl bg-muted/50 hover:bg-muted transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white text-sm font-bold">
                              {index + 1}
                            </span>
                            <div className="flex items-center gap-2">
                              {getCommandIcon(stat.command)}
                              <code className="text-sm font-mono">{stat.command}</code>
                            </div>
                          </div>
                          <Badge className="bg-emerald-500 hover:bg-emerald-600">{stat.count}x</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="border-0 shadow-lg">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-amber-500" />
                    Available Commands
                  </CardTitle>
                  <CardDescription>Commands that the bot responds to</CardDescription>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[450px]">
                    <div className="space-y-2">
                      {/* Utilitas */}
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 py-1">Utilitas</div>
                      {[
                        { cmd: '.menu', desc: 'Menampilkan menu bot', icon: <BookOpen className="w-4 h-4" /> },
                        { cmd: '.help', desc: 'Bantuan cara menggunakan bot', icon: <AlertCircle className="w-4 h-4" /> },
                      ].map((item) => (
                        <div key={item.cmd} className="flex items-center gap-3 p-3 rounded-xl bg-muted/30 hover:bg-muted/50 transition-colors">
                          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600">{item.icon}</div>
                          <div className="flex-1">
                            <code className="text-sm font-mono text-emerald-600">{item.cmd}</code>
                            <p className="text-xs text-muted-foreground">{item.desc}</p>
                          </div>
                        </div>
                      ))}
                      
                      {/* Kreatif */}
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 py-1 mt-4">Kreatif</div>
                      {[
                        { cmd: '.pantun', desc: 'Membuat pantun (jenaka/sedih/romantis)', icon: <Sparkles className="w-4 h-4" /> },
                        { cmd: '.puisi', desc: 'Membuat puisi', icon: <BookOpen className="w-4 h-4" /> },
                        { cmd: '.cerpen', desc: 'Membuat cerita pendek', icon: <BookOpen className="w-4 h-4" /> },
                        { cmd: '.gombalin', desc: 'Gombalan untuk seseorang', icon: <Heart className="w-4 h-4" /> },
                        { cmd: '.joke', desc: 'Joke/jokes terupdate', icon: <Laugh className="w-4 h-4" /> },
                        { cmd: '.motivasi', desc: 'Kata motivasi', icon: <Zap className="w-4 h-4" /> },
                        { cmd: '.quote', desc: 'Quote bijak', icon: <Quote className="w-4 h-4" /> },
                        { cmd: '.fact', desc: 'Fakta menarik terupdate', icon: <Sparkles className="w-4 h-4" /> },
                        { cmd: '.curhat', desc: 'Bot mendengarkan curhatmu', icon: <Heart className="w-4 h-4" /> },
                      ].map((item) => (
                        <div key={item.cmd} className="flex items-center gap-3 p-3 rounded-xl bg-muted/30 hover:bg-muted/50 transition-colors">
                          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600">{item.icon}</div>
                          <div className="flex-1">
                            <code className="text-sm font-mono text-emerald-600">{item.cmd}</code>
                            <p className="text-xs text-muted-foreground">{item.desc}</p>
                          </div>
                        </div>
                      ))}
                      
                      {/* Ajakan */}
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 py-1 mt-4">Ajakan (Bahasa Jawa) + Gambar</div>
                      {[
                        { cmd: '.ngopi', desc: 'Ajak ngopi + gambar', icon: <Coffee className="w-4 h-4" /> },
                        { cmd: '.mangan', desc: 'Ajak mangan + gambar', icon: <Utensils className="w-4 h-4" /> },
                        { cmd: '.nyusu', desc: 'Ajak minum susu + gambar', icon: <Coffee className="w-4 h-4" /> },
                        { cmd: '.makan', desc: 'Ajak makan + gambar', icon: <Utensils className="w-4 h-4" /> },
                        { cmd: '.madang', desc: 'Ajak madang + gambar', icon: <Utensils className="w-4 h-4" /> },
                        { cmd: '.teh', desc: 'Ajak ngombe teh + gambar', icon: <Coffee className="w-4 h-4" /> },
                        { cmd: '.wedang', desc: 'Ajak ngombe wedang + gambar', icon: <Coffee className="w-4 h-4" /> },
                      ].map((item) => (
                        <div key={item.cmd} className="flex items-center gap-3 p-3 rounded-xl bg-muted/30 hover:bg-muted/50 transition-colors">
                          <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center text-teal-600">{item.icon}</div>
                          <div className="flex-1">
                            <code className="text-sm font-mono text-teal-600">{item.cmd}</code>
                            <p className="text-xs text-muted-foreground">{item.desc}</p>
                          </div>
                        </div>
                      ))}
                      
                      {/* Game Center */}
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 py-1 mt-4">🎮 Game Center</div>
                      {[
                        { cmd: '.tebakkata', desc: 'Tebak kata dari petunjuk', icon: <Sparkles className="w-4 h-4" /> },
                        { cmd: '.caklontong', desc: 'Tebak-tebakan lucu khas Indonesia', icon: <Laugh className="w-4 h-4" /> },
                        { cmd: '.tebakgambar', desc: 'Tebak gambar', icon: <Activity className="w-4 h-4" /> },
                        { cmd: '.quiz', desc: 'Quiz pengetahuan umum', icon: <Zap className="w-4 h-4" /> },
                        { cmd: '.skor', desc: 'Lihat skor kamu (1x per 3 menit)', icon: <BarChart3 className="w-4 h-4" /> },
                        { cmd: '.ranking', desc: 'Lihat ranking grup (1x per 3 menit)', icon: <Users className="w-4 h-4" /> },
                        { cmd: '.nyerah', desc: 'Menyerah dari game (tunjuk jawaban)', icon: <AlertCircle className="w-4 h-4" /> },
                      ].map((item) => (
                        <div key={item.cmd} className="flex items-center gap-3 p-3 rounded-xl bg-muted/30 hover:bg-muted/50 transition-colors">
                          <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-600">{item.icon}</div>
                          <div className="flex-1">
                            <code className="text-sm font-mono text-amber-600">{item.cmd}</code>
                            <p className="text-xs text-muted-foreground">{item.desc}</p>
                          </div>
                        </div>
                      ))}
                      
                      {/* AI */}
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 py-1 mt-4">AI</div>
                      {[
                        { cmd: '.ai', desc: 'Tanya AI (di grup)', icon: <Bot className="w-4 h-4" /> },
                      ].map((item) => (
                        <div key={item.cmd} className="flex items-center gap-3 p-3 rounded-xl bg-muted/30 hover:bg-muted/50 transition-colors">
                          <div className="w-8 h-8 rounded-lg bg-purple-500/10 flex items-center justify-center text-purple-600">{item.icon}</div>
                          <div className="flex-1">
                            <code className="text-sm font-mono text-purple-600">{item.cmd}</code>
                            <p className="text-xs text-muted-foreground">{item.desc}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Settings Tab */}
          <TabsContent value="settings">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="border-0 shadow-lg">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Settings className="w-5 h-5 text-emerald-500" />
                    Bot Settings
                  </CardTitle>
                  <CardDescription>Configure bot behavior</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {settings.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground">
                        No settings available
                      </div>
                    ) : (
                      settings.map((setting) => (
                        <div key={setting.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border rounded-xl hover:border-emerald-500/30 transition-colors">
                          <div>
                            <Label className="font-medium">{setting.key}</Label>
                            <p className="text-sm text-muted-foreground">
                              {setting.description || 'No description'}
                            </p>
                          </div>
                          <Input
                            value={setting.value}
                            onChange={(e) => {
                              handleSettingUpdate(setting.key, e.target.value);
                            }}
                            className="sm:w-48"
                          />
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="border-0 shadow-lg">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Bot className="w-5 h-5 text-teal-500" />
                    Bot Status
                  </CardTitle>
                  <CardDescription>Current bot information</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between p-4 bg-muted/50 rounded-xl">
                      <div className="flex items-center gap-3">
                        <div className={`w-3 h-3 rounded-full ${
                          botState.status === 'ready' ? 'bg-emerald-500' :
                          botState.status === 'connecting' ? 'bg-amber-500 animate-pulse' :
                          botState.status === 'connected' ? 'bg-teal-500' : 'bg-red-500'
                        }`} />
                        <span className="font-medium">Status</span>
                      </div>
                      <Badge className={`${
                        botState.status === 'ready' ? 'bg-emerald-500' :
                        botState.status === 'connecting' ? 'bg-amber-500' :
                        botState.status === 'connected' ? 'bg-teal-500' : 'bg-red-500'
                      }`}>
                        {botState.status}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between p-4 bg-muted/50 rounded-xl">
                      <div className="flex items-center gap-3">
                        <Phone className="w-4 h-4 text-muted-foreground" />
                        <span className="font-medium">Phone Number</span>
                      </div>
                      <span className="text-sm">{botState.phoneNumber || 'Not connected'}</span>
                    </div>
                    <div className="flex items-center justify-between p-4 bg-muted/50 rounded-xl">
                      <div className="flex items-center gap-3">
                        <Clock className="w-4 h-4 text-muted-foreground" />
                        <span className="font-medium">Last Activity</span>
                      </div>
                      <span className="text-sm">
                        {botState.lastActivity 
                          ? new Date(botState.lastActivity).toLocaleString()
                          : 'No activity'
                        }
                      </span>
                    </div>
                    <Separator />
                    <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                      <div className="flex items-center gap-2 mb-2">
                        <Sparkles className="w-4 h-4 text-emerald-500" />
                        <span className="font-medium text-emerald-600">AI Features</span>
                      </div>
                      <ul className="text-sm text-muted-foreground space-y-1">
                        <li>• Web search for up-to-date info</li>
                        <li>• 20 chat history memory (private chat)</li>
                        <li>• Image generation for commands</li>
                        <li>• Javanese language support</li>
                      </ul>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Backup Tab */}
          <TabsContent value="backup" className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Create Backup */}
              <Card className="border-0 shadow-lg">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Database className="w-5 h-5 text-emerald-500" />
                    Create Backup
                  </CardTitle>
                  <CardDescription>Export all data to a backup file</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="p-4 bg-muted/50 rounded-xl">
                    <p className="text-sm text-muted-foreground mb-3">
                      This will create a backup of:
                    </p>
                    <ul className="text-sm space-y-1">
                      <li className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-emerald-500" />
                        {stats.totalContacts} Contacts
                      </li>
                      <li className="flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-teal-500" />
                        {stats.totalChats} Chat Logs
                      </li>
                      <li className="flex items-center gap-2">
                        <Zap className="w-4 h-4 text-amber-500" />
                        {stats.totalCommands} Command Logs
                      </li>
                    </ul>
                  </div>
                  
                  <Button 
                    className="w-full bg-emerald-500 hover:bg-emerald-600"
                    onClick={() => {
                      if (socketRef.current) {
                        setBackupLoading(true);
                        setBackupMessage(null);
                        socketRef.current.emit('backup:create');
                      }
                    }}
                    disabled={backupLoading}
                  >
                    {backupLoading ? (
                      <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4 mr-2" />
                    )}
                    {backupLoading ? 'Creating Backup...' : 'Create Backup'}
                  </Button>
                </CardContent>
              </Card>

              {/* Restore Backup */}
              <Card className="border-0 shadow-lg">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Upload className="w-5 h-5 text-teal-500" />
                    Restore Backup
                  </CardTitle>
                  <CardDescription>Import data from a backup file</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-500 mt-0.5" />
                      <div className="text-sm">
                        <p className="font-medium text-amber-600">Warning</p>
                        <p className="text-muted-foreground">
                          Restoring will replace all current data. Make sure to backup first!
                        </p>
                      </div>
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="restore-file">Select backup file (.json)</Label>
                    <Input
                      id="restore-file"
                      type="file"
                      accept=".json"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && socketRef.current) {
                          const reader = new FileReader();
                          reader.onload = (event) => {
                            try {
                              const backupData = JSON.parse(event.target?.result as string);
                              setBackupLoading(true);
                              setBackupMessage(null);
                              socketRef.current?.emit('backup:restore', backupData);
                            } catch {
                              setBackupMessage({ type: 'error', text: 'Invalid backup file format' });
                            }
                          };
                          reader.readAsText(file);
                        }
                      }}
                      disabled={backupLoading}
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Backup Message */}
            {backupMessage && (
              <Card className={`border-0 shadow-lg ${backupMessage.type === 'success' ? 'bg-emerald-500/10' : 'bg-red-500/10'}`}>
                <CardContent className="p-4">
                  <div className="flex items-center gap-2">
                    {backupMessage.type === 'success' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-red-500" />
                    )}
                    <span className={backupMessage.type === 'success' ? 'text-emerald-600' : 'text-red-600'}>
                      {backupMessage.text}
                    </span>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Backup History */}
            <Card className="border-0 shadow-lg">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <HardDrive className="w-5 h-5 text-amber-500" />
                  Backup History
                </CardTitle>
                <CardDescription>Available backup files ({backups.length})</CardDescription>
              </CardHeader>
              <CardContent>
                {backups.length === 0 ? (
                  <div className="text-center py-12">
                    <Database className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
                    <p className="text-muted-foreground">No backups yet</p>
                    <p className="text-sm text-muted-foreground">Create your first backup above</p>
                  </div>
                ) : (
                  <ScrollArea className="h-[300px]">
                    <div className="space-y-3">
                      {backups.map((backup) => (
                        <div 
                          key={backup.filename}
                          className="flex items-center justify-between p-4 rounded-xl bg-muted/50 hover:bg-muted transition-colors"
                        >
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <Database className="w-4 h-4 text-emerald-500" />
                              <span className="font-medium text-sm">{backup.filename}</span>
                            </div>
                            <div className="flex items-center gap-4 text-xs text-muted-foreground">
                              <span>{new Date(backup.createdAt).toLocaleString()}</span>
                              <span>{backup.size}</span>
                              <span>{backup.stats.totalContacts} contacts</span>
                              <span>{backup.stats.totalGameScores} scores</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-emerald-500/30 hover:bg-emerald-500/10 hover:text-emerald-600"
                              onClick={() => {
                                if (socketRef.current) {
                                  socketRef.current.emit('backup:download', backup.filename);
                                }
                              }}
                            >
                              <Download className="w-4 h-4 mr-1" />
                              Download
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-red-500/30 hover:bg-red-500/10 hover:text-red-600"
                              onClick={() => {
                                if (socketRef.current && confirm('Delete this backup?')) {
                                  socketRef.current.emit('backup:delete', backup.filename);
                                }
                              }}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      {/* Footer */}
      <footer className="border-t bg-card/80 backdrop-blur-sm mt-auto">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-emerald-500" />
              <span>WhatsApp Bot Dashboard v1.0</span>
            </div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Powered by AI</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
