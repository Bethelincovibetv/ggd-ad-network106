import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCallLogForUser,
  resolveCallLogCounterparty,
  buildDirectChatUrl,
  parseDirectChatTargetFromSearch,
  buildMissedCallNavTarget,
  isMissedCallNotification,
  extractMissedCallContact,
} from './callChatNavigation';

describe('callChatNavigation', () => {
  it('classifies missed calls exclusively on the callee side and dialed calls on the caller side', () => {
    // Unanswered call on callee side -> Missed Call
    const calleeMissed = classifyCallLogForUser(
      {
        callerId: 'user-caller-1',
        callerName: 'Adaeze Boutique',
        callerAvatar: 'https://cdn.example.com/ada.jpg',
        calleeId: 'user-me-2',
        calleeName: 'Chidi Tech',
        status: 'missed',
        callType: 'video',
      },
      'user-me-2'
    );

    assert.equal(calleeMissed.targetId, 'user-caller-1');
    assert.equal(calleeMissed.targetName, 'Adaeze Boutique');
    assert.equal(calleeMissed.targetAvatar, 'https://cdn.example.com/ada.jpg');
    assert.equal(calleeMissed.isMissed, true);
    assert.equal(calleeMissed.isCaller, false);
    assert.equal(calleeMissed.category, 'missed');
    assert.equal(calleeMissed.label, 'Missed Call');

    // Same unanswered call on caller side -> Dialed (never Missed)
    const callerDialedNoAnswer = classifyCallLogForUser(
      {
        callerId: 'user-me-2',
        callerName: 'Chidi Tech',
        calleeId: 'user-other-3',
        calleeName: 'Lagos Logistics',
        calleeAvatar: 'https://cdn.example.com/lagos.jpg',
        status: 'missed',
      },
      'user-me-2'
    );

    assert.equal(callerDialedNoAnswer.targetId, 'user-other-3');
    assert.equal(callerDialedNoAnswer.targetName, 'Lagos Logistics');
    assert.equal(callerDialedNoAnswer.isMissed, false);
    assert.equal(callerDialedNoAnswer.isCaller, true);
    assert.equal(callerDialedNoAnswer.category, 'dialed');
    assert.equal(callerDialedNoAnswer.label, 'Dialed');
    assert.equal(callerDialedNoAnswer.subStatus, 'No answer');

    // Declined outgoing call on caller side -> Dialed (Declined)
    const callerDeclined = resolveCallLogCounterparty(
      {
        callerId: 'user-me-2',
        callerName: 'Chidi Tech',
        calleeId: 'user-other-3',
        calleeName: 'Lagos Logistics',
        status: 'rejected',
      },
      'user-me-2'
    );
    assert.equal(callerDeclined.isMissed, false);
    assert.equal(callerDeclined.isCaller, true);

    // Answered incoming call on callee side -> Incoming
    const calleeAnswered = classifyCallLogForUser(
      {
        callerId: 'user-caller-1',
        callerName: 'Adaeze Boutique',
        calleeId: 'user-me-2',
        calleeName: 'Chidi Tech',
        status: 'ended',
      },
      'user-me-2'
    );
    assert.equal(calleeAnswered.isMissed, false);
    assert.equal(calleeAnswered.isCaller, false);
    assert.equal(calleeAnswered.category, 'incoming');
    assert.equal(calleeAnswered.label, 'Incoming');
  });

  it('builds and parses direct chat URLs with contact metadata', () => {
    const url = buildDirectChatUrl({
      userId: 'abc-123',
      name: 'Naija Gadgets',
      avatar: 'https://cdn.example.com/ng.png',
    });

    assert.ok(url.startsWith('/?'));
    const query = url.slice(url.indexOf('?'));
    const parsed = parseDirectChatTargetFromSearch(query);

    assert.deepEqual(parsed, {
      userId: 'abc-123',
      name: 'Naija Gadgets',
      avatar: 'https://cdn.example.com/ng.png',
    });
  });

  it('round-trips missed call notification metadata cleanly', () => {
    const navTarget = buildMissedCallNavTarget({
      callerId: 'caller-99',
      callerName: 'Emeka Motors',
      callerAvatar: 'https://cdn.example.com/emeka.png',
      callType: 'video',
    });

    const notif = {
      id: 'notif-1',
      type: 'missed_call',
      title: 'Missed Video Call from Emeka Motors',
      message: 'You missed a video call from Emeka Motors.',
      nav_target: navTarget,
      link_url: buildDirectChatUrl({
        userId: 'caller-99',
        name: 'Emeka Motors',
        avatar: 'https://cdn.example.com/emeka.png',
      }),
    };

    assert.equal(isMissedCallNotification(notif), true);
    assert.deepEqual(extractMissedCallContact(notif), {
      callerId: 'caller-99',
      callerName: 'Emeka Motors',
      callerAvatar: 'https://cdn.example.com/emeka.png',
      callType: 'video',
    });
  });

  it('returns null for non-missed-call notifications', () => {
    const normalNotif = {
      type: 'credit_transfer',
      title: 'You received 500 GGG credits',
      nav_target: 'receipt:trx-1',
    };
    assert.equal(isMissedCallNotification(normalNotif), false);
    assert.equal(extractMissedCallContact(normalNotif), null);
  });
});
