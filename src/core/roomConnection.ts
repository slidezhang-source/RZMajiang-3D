import { OnlineGameClient } from '@rz-client/online/OnlineGameClient';
import type { ClientCommandType, ErrorPayload, RoomBindingPayload, ServerMessageEnvelope } from '@server/protocol';

const storageKey = 'rzmajiang-online-resume';
const timeoutMs = 10_000;
type Command = ClientCommandType | 'opening_ready' | 'set_initial_coins' | 'set_round_limit'
  | 'set_seat_voice' | 'continue_series' | 'end_series';

function savedBinding(): RoomBindingPayload | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (value?.roomId && value.roomCode && value.resumeToken) return value;
  } catch { /* 无存储权限时仍允许在当前页联机 */ }
}

export function retryDelay(attempt: number) {
  return Math.min(15000, 1000 * 2 ** Math.min(attempt, 4)) * (0.8 + Math.random() * 0.2);
}

interface Callbacks {
  message(message: ServerMessageEnvelope): void;
  status(connected: boolean, reconnecting: boolean): void;
  reset(error: string | null): void;
  pending(value: boolean): void;
}

// 每次重连创建独立客户端，旧连接的延迟消息和 close 不再影响新会话。
export class RoomConnection {
  private client?: OnlineGameClient;
  private binding = savedBinding();
  private ready = false;
  private attempt = 0;
  private retry?: ReturnType<typeof setTimeout>;
  private watchdog?: ReturnType<typeof setTimeout>;
  private actionId?: string;
  private syncing = false;

  constructor(private callbacks: Callbacks) {}

  private stopClient() {
    const old = this.client;
    this.client = undefined;
    this.ready = false;
    this.syncing = false;
    this.actionId = undefined;
    clearTimeout(this.watchdog);
    clearTimeout(this.retry);
    this.retry = undefined;
    old?.close();
  }

  dispose = () => this.stopClient();

  private lost() {
    this.stopClient();
    this.callbacks.pending(false);
    this.callbacks.status(false, !!this.binding);
    if (this.binding) this.retry = setTimeout(this.resume, retryDelay(this.attempt++));
    else this.callbacks.reset('无法连接联机服务，请重试');
  }

  private watch() {
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => this.lost(), timeoutMs);
  }

  private async open(type: 'resume_room' | 'create_room' | 'join_room', payload: unknown) {
    const client = new OnlineGameClient({
      onConnectionChange: connected => {
        if (client === this.client && !connected) this.lost();
      },
      onMessage: message => {
        if (client === this.client) this.receive(message);
      },
    });
    this.client = client;
    this.watch();
    try {
      await client.connect();
      if (client === this.client) client.send(type, payload);
    } catch {
      if (client === this.client) this.lost();
    }
  }

  resume = () => {
    if (!this.binding || this.client) return;
    clearTimeout(this.retry);
    this.retry = undefined;
    this.callbacks.status(false, true);
    const { roomCode, resumeToken } = this.binding;
    void this.open('resume_room', { roomCode, resumeToken });
  };

  enter(type: 'create_room' | 'join_room', payload: unknown) {
    if (this.binding || this.client) throw new Error('正在连接房间');
    return this.open(type, payload);
  }

  private receive(message: ServerMessageEnvelope) {
    const { type, payload } = message;
    if (type === 'room_created' || type === 'room_joined' || type === 'room_resumed') {
      this.binding = payload as RoomBindingPayload;
      try { localStorage.setItem(storageKey, JSON.stringify(this.binding)); } catch { /* 仅当前页 */ }
      clearTimeout(this.watchdog);
      this.ready = true;
      this.attempt = 0;
      this.callbacks.status(true, false);
      return;
    }
    if (type === 'error') {
      const error = payload as ErrorPayload;
      if (!this.ready || error.code === 'SESSION_REPLACED' || error.code === 'PROTOCOL_MISMATCH') {
        this.reset(error.message);
        return;
      }
    }
    if (type === 'state_sync' && this.syncing) {
      this.syncing = false;
      clearTimeout(this.watchdog);
      this.callbacks.pending(false);
    }
    if (this.actionId && (type === 'command_result' || type === 'error')) {
      const result = payload as { commandId?: string; accepted?: boolean };
      if (result.commandId === this.actionId) {
        this.actionId = undefined;
        if (result.accepted) {
          clearTimeout(this.watchdog);
          this.callbacks.pending(false);
        } else {
          this.syncing = true;
          this.watch();
          this.send('request_sync', {});
        }
      }
    }
    this.callbacks.message(message);
  }

  send(type: Command, payload: unknown) {
    if (!this.ready || !this.client || !this.binding) return false;
    if (type === 'submit_action' && (this.actionId || this.syncing)) return false;
    try {
      const id = this.client.send(type as ClientCommandType, payload, this.binding.roomId);
      if (type === 'submit_action') {
        // 不自动重发出牌。确认超时后重新取得权威快照。
        this.actionId = id;
        this.callbacks.pending(true);
        this.watch();
      }
      return true;
    } catch {
      this.lost();
      return false;
    }
  }

  private reset(error: string | null) {
    this.stopClient();
    const previous = this.binding;
    this.binding = undefined;
    this.attempt = 0;
    try {
      // 新标签页可能已经写入轮换后的凭证。
      if (previous && savedBinding()?.resumeToken === previous.resumeToken) localStorage.removeItem(storageKey);
    } catch { /* 清理内存状态不依赖浏览器存储 */ }
    this.callbacks.pending(false);
    this.callbacks.reset(error);
  }

  leave() {
    try {
      this.send('leave_room', {});
    } finally {
      this.reset(null);
    }
  }
}
