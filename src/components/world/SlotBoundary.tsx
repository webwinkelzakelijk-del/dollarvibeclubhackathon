"use client";

import { Component, type ReactNode } from "react";

/** Isolates one plugin slot: if it throws, it renders nothing and the world keeps running. */
export class SlotBoundary extends Component<{ name: string; children: ReactNode; fallback?: ReactNode; onError?: (e: unknown) => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn(`[world] plugin slot "${this.props.name}" crashed and was disabled:`, error);
    this.props.onError?.(error);
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
