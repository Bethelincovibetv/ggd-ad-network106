import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { CallLogRecord } from '@/services/callLogService';

const { startCallMock, mockLogs } = vi.hoisted(() => ({
  startCallMock: vi.fn(),
  mockLogs: [
    {
      id: 'log-incoming-missed',
      callId: 'c1',
      callerId: 'user-adaeze',
      callerName: 'Adaeze Boutique',
      calleeId: 'user-me',
      calleeName: 'Me',
      callType: 'video',
      status: 'missed',
      durationSeconds: 0,
      participants: ['user-adaeze', 'user-me'],
      createdAt: '2026-12-07T10:00:00.000Z',
    },
    {
      id: 'log-outgoing-unanswered',
      callId: 'c2',
      callerId: 'user-me',
      callerName: 'Me',
      calleeId: 'user-lagos',
      calleeName: 'Lagos Logistics',
      callType: 'audio',
      status: 'missed',
      durationSeconds: 0,
      participants: ['user-me', 'user-lagos'],
      createdAt: '2026-12-07T09:00:00.000Z',
    },
    {
      id: 'log-incoming-answered',
      callId: 'c3',
      callerId: 'user-chidi',
      callerName: 'Chidi Tech',
      calleeId: 'user-me',
      calleeName: 'Me',
      callType: 'audio',
      status: 'ended',
      durationSeconds: 95,
      participants: ['user-chidi', 'user-me'],
      createdAt: '2026-12-07T08:00:00.000Z',
    },
  ] as CallLogRecord[],
}));

vi.mock('@/services/callLogService', () => ({
  subscribeUserCallLogs: (_userId: string, onUpdate: (logs: CallLogRecord[]) => void) => {
    onUpdate(mockLogs);
    return () => {};
  },
  deleteCallLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/contexts/CallContext', () => ({
  useWebRTCCall: () => ({
    startCall: startCallMock,
    callStatus: 'idle',
  }),
}));

vi.mock('@/contexts/PresenceContext', () => ({
  usePresence: () => ({
    isUserOnline: (uid?: string | null) => uid === 'user-adaeze',
  }),
}));

import { CallHistoryList } from './CallHistoryList';

describe('CallHistoryList Missed vs Dialed categorization and Presence indicators', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows Dialed tab instead of Outgoing and isolates Missed calls to unanswered incoming calls', () => {
    render(
      <MemoryRouter>
        <CallHistoryList userId="user-me" />
      </MemoryRouter>
    );

    // Filter tabs: All, Missed, Incoming, Dialed (no Outgoing)
    expect(screen.getByRole('tab', { name: /^All$/i })).toBeTruthy();
    const missedTab = screen.getByRole('tab', { name: /Missed/i });
    const incomingTab = screen.getByRole('tab', { name: /Incoming/i });
    const dialedTab = screen.getByRole('tab', { name: /^Dialed$/i });
    expect(screen.queryByRole('tab', { name: /Outgoing/i })).toBeNull();

    // All view shows Missed Call for Adaeze, Dialed for Lagos Logistics, Incoming for Chidi
    expect(screen.getByText('Adaeze Boutique')).toBeTruthy();
    expect(screen.getByText('Lagos Logistics')).toBeTruthy();
    expect(screen.getByText('Chidi Tech')).toBeTruthy();
    expect(screen.getByText('Missed Call')).toBeTruthy();
    expect(screen.getAllByText('Dialed').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/No answer/i)).toBeTruthy();

    // Online / Offline indicators
    expect(screen.getAllByText('Online').length).toBe(1);
    expect(screen.getAllByText('Offline').length).toBe(2);

    // Missed tab only includes unanswered incoming call (Adaeze), NOT dialed call (Lagos Logistics)
    fireEvent.mouseDown(missedTab);
    fireEvent.click(missedTab);
    expect(screen.getByText('Adaeze Boutique')).toBeTruthy();
    expect(screen.queryByText('Lagos Logistics')).toBeNull();
    expect(screen.queryByText('Chidi Tech')).toBeNull();

    // Dialed tab shows outgoing call (Lagos Logistics), even though status was 'missed'
    fireEvent.mouseDown(dialedTab);
    fireEvent.click(dialedTab);
    expect(screen.getByText('Lagos Logistics')).toBeTruthy();
    expect(screen.queryByText('Adaeze Boutique')).toBeNull();
    expect(screen.queryByText('Chidi Tech')).toBeNull();

    // Incoming tab shows answered incoming call (Chidi Tech)
    fireEvent.mouseDown(incomingTab);
    fireEvent.click(incomingTab);
    expect(screen.getByText('Chidi Tech')).toBeTruthy();
    expect(screen.queryByText('Adaeze Boutique')).toBeNull();
    expect(screen.queryByText('Lagos Logistics')).toBeNull();
  });
});
