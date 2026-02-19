import { NextResponse } from 'next/server';
import { io } from 'socket.io-client';

export async function POST() {
  return new Promise((resolve) => {
    try {
      const socket = io('http://localhost:3003', {
        transports: ['websocket', 'polling'],
        reconnection: false,
        timeout: 5000
      });

      socket.on('connect', () => {
        // Send disconnect command to bot service
        socket.emit('bot:disconnect');
        
        setTimeout(() => {
          socket.disconnect();
          resolve(NextResponse.json({ 
            success: true, 
            message: 'Bot disconnect command sent successfully' 
          }));
        }, 1000);
      });

      socket.on('connect_error', (error: any) => {
        resolve(NextResponse.json({ 
          success: false, 
          error: 'Bot service is not running',
          details: error.message 
        }, { status: 500 }));
      });

      // Timeout after 5 seconds
      setTimeout(() => {
        socket.disconnect();
        resolve(NextResponse.json({ 
          success: false, 
          error: 'Connection timeout' 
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
