import { NextResponse } from 'next/server';
import { io } from 'socket.io-client';

export async function GET() {
  return new Promise((resolve) => {
    try {
      const socket = io('http://localhost:3003', {
        transports: ['websocket', 'polling'],
        reconnection: false,
        timeout: 3000
      });

      socket.on('connect', () => {
        socket.disconnect();
        resolve(NextResponse.json({ 
          success: true, 
          running: true,
          message: 'Bot service is running'
        }));
      });

      socket.on('connect_error', () => {
        resolve(NextResponse.json({ 
          success: true, 
          running: false,
          message: 'Bot service is not running'
        }));
      });

      // Timeout after 3 seconds
      setTimeout(() => {
        socket.disconnect();
        resolve(NextResponse.json({ 
          success: true, 
          running: false,
          message: 'Bot service is not responding'
        }));
      }, 3000);

    } catch (error: any) {
      resolve(NextResponse.json({ 
        success: false, 
        running: false,
        error: error.message 
      }, { status: 500 }));
    }
  });
}
