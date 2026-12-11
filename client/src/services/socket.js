import { io } from 'socket.io-client';

export function createSocketConnection() {
  const socketUrl = import.meta.env.VITE_SOCKET_URL || undefined;
  return io(socketUrl, {
    withCredentials: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}
