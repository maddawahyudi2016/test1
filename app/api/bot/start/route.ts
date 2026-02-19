import { NextResponse } from 'next/server';
import { io } from 'socket.io-client';

// Socket client to communicate with bot service
let socketClient: any = null;

function getSocketClient() {
  if (!socketClient || !socketClient.connected) {
    socketClient = io('http://localhost:3003', {
      transports: ['websocket', 'polling'],
      reconnection: false
    });
  }
  return socketClient;
}

export async function GET() {
  try {
    return NextResponse.json({ 
      success: true, 
      message: 'Use POST to start bot connection'
    });
  } catch (error: any) {
    return NextResponse.json({ 
      success: false, 
      error: error.message 
    }, { status: 500 });
  }
}

export async function POST() {
  return new Promise((resolve) => {
    try {
      const socket = io('http://localhost:3003', {
        transports: ['websocket', 'polling'],
        reconnection: false,
        timeout: 5000
      });

      socket.on('connect', () => {
        // Send connect command to bot service
        socket.emit('bot:connect');
        
        setTimeout(() => {
          socket.disconnect();
          resolve(NextResponse.json({ 
            success: true, 
            message: 'Bot connect command sent successfully' 
          }));
        }, 1000);
      });

      socket.on('connect_error', (error: any) => {
        resolve(NextResponse.json({ 
          success: false, 
          error: 'Bot service is not running. Please ensure the service is started.',
          details: error.message 
        }, { status: 500 }));
      });

      // Timeout after 5 seconds
      setTimeout(() => {
        socket.disconnect();
        resolve(NextResponse.json({ 
          success: false, 
          error: 'Connection timeout - bot service may not be running' 
        }, { status: 500 }));
      }, 5000);

    } catch (error: any) {
      resolve(NextResponse.json({ 
        success: false, 
        error: error.message 
      }, { status: 500 }));
    }
  });
}
