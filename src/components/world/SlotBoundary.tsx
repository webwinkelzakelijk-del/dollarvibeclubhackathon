"use client";

import { Component, type ReactNode } from "react";

/** Isolates one plugin slot: if it throws, it renders nothing and the world keeps running. */
export class SlotBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn(`[world] plugin slot "${this.props.name}" crashed and was disabled:`, error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
