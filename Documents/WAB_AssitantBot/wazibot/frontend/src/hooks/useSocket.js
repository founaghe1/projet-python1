import { useEffect, useRef } from "react";
import { io } from "socket.io-client";

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:4000";

let socket = null;

export function useSocket(handlers = {}, userId = null) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!socket) {
      socket = io(SOCKET_URL, { transports: ["websocket"], autoConnect: true });
    }

    const onMessageNew         = (data) => handlersRef.current.onMessage?.(data);
    const onOrderNew           = (data) => handlersRef.current.onOrder?.(data);
    const onOrderUpdated       = (data) => handlersRef.current.onOrderUpdated?.(data);
    const onPaymentConfirmed   = (data) => handlersRef.current.onPayment?.(data);
    const onPaymentNew         = (data) => handlersRef.current.onPaymentNew?.(data);
    const onClientNew          = (data) => handlersRef.current.onClient?.(data);
    const onBroadcastDone      = (data) => handlersRef.current.onBroadcastDone?.(data);
    const onWinbackDone        = (data) => handlersRef.current.onWinbackDone?.(data);
    const onOrderScreenshot    = (data) => handlersRef.current.onOrderScreenshot?.(data);
    const onScreenshotUnlinked = (data) => handlersRef.current.onScreenshotUnlinked?.(data);
    const onNoteNew            = (data) => handlersRef.current.onNoteNew?.(data);

    socket.on("message:new",         onMessageNew);
    socket.on("order:new",           onOrderNew);
    socket.on("order:updated",       onOrderUpdated);
    socket.on("payment:confirmed",   onPaymentConfirmed);
    socket.on("payment:new",         onPaymentNew);
    socket.on("client:new",          onClientNew);
    socket.on("broadcast:done",      onBroadcastDone);
    socket.on("winback:done",        onWinbackDone);
    socket.on("order:screenshot",    onOrderScreenshot);
    socket.on("screenshot:unlinked", onScreenshotUnlinked);
    socket.on("note:new",            onNoteNew);

    return () => {
      socket.off("message:new",         onMessageNew);
      socket.off("order:new",           onOrderNew);
      socket.off("order:updated",       onOrderUpdated);
      socket.off("payment:confirmed",   onPaymentConfirmed);
      socket.off("payment:new",         onPaymentNew);
      socket.off("client:new",          onClientNew);
      socket.off("broadcast:done",      onBroadcastDone);
      socket.off("winback:done",        onWinbackDone);
      socket.off("order:screenshot",    onOrderScreenshot);
      socket.off("screenshot:unlinked", onScreenshotUnlinked);
      socket.off("note:new",            onNoteNew);
    };
  }, []);

  // Identifier le vendeur + heartbeat toutes les 2 minutes
  useEffect(() => {
    if (!userId) return;

    const identify = () => socket?.emit("user:identify", userId);

    socket?.on("connect", identify);
    if (socket?.connected) identify();

    // Heartbeat : re-signale la présence même sans requête API
    const heartbeat = setInterval(() => {
      if (socket?.connected) socket.emit("user:identify", userId);
    }, 2 * 60 * 1000); // toutes les 2 minutes

    return () => {
      socket?.off("connect", identify);
      clearInterval(heartbeat);
      if (socket?.connected) socket.emit("user:offline");
    };
  }, [userId]);

  return socket;
}
