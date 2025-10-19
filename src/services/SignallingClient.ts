// services/SignalingClient.ts
export class SignalingClient {
  private socket: WebSocket | null = null;
  private url: string;
  private state: "disconnected" | "connecting" | "connected" = "disconnected";

  private onMessageCallback?: (data: any) => void;

  constructor(url: string) {
    this.url = url;
  }

  connect(pearName: string) {
    this.socket = new WebSocket(this.url);

    this.socket.onopen = () => {
      console.log("✅ Connected to signaling server",  pearName);
      this.send({ action: "sendMessage", type: 'register', peerName: pearName });
      this.state = "connected";
    };

    this.socket.onmessage = (event) => {
      const data = JSON.parse(event.data);           
      console.log("📩 Signal received:", data);
      if (this.onMessageCallback) this.onMessageCallback(data);
    };

    this.socket.onerror = (err) => console.error("⚠️ WebSocket error:", err);
    this.socket.onclose = () => {        
        console.warn("❌ Disconnected from signaling server");
        //this.send({ action: "sendMessage", type: 'deregister', peerName: this.peerName });
    } 
  }

  send(data: any) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      data.action = "sendMessage";
      console.log("📤 Sending signal:", data);
      this.socket.send(JSON.stringify(data));
    } else {
      console.warn("⚠️ Tried to send before WebSocket was open:", data);
    }
  }

  onMessage(callback: (data: any) => void) {
    this.onMessageCallback = callback;
  }

  isConnected(): boolean {
    return this.state === "connected";
  }
}
