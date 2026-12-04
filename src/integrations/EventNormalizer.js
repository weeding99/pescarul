/**
 * Adaptable TikFinity & Simulator event normalizer.
 * Handles varied TikFinity / TikTok-Live-Connector JSON structures without assuming
 * fixed field names, safely deduplicates combo repeat-end events, and tracks delta coins.
 */
export class EventNormalizer {
  constructor({ dedupeWindowMs = 4000 } = {}) {
    this.dedupeWindowMs = dedupeWindowMs;
    this.comboState = new Map(); // key -> { lastRepeatCount, completedAt }
    this.recentEventIds = new Map(); // msgId -> timestamp
  }

  setDedupeWindowMs(ms) {
    this.dedupeWindowMs = Math.max(0, Number(ms || 0));
  }

  normalize(rawPayload) {
    const now = Date.now();
    if (!rawPayload || typeof rawPayload !== 'object') {
      return { type: 'unknown', timestamp: now, raw: rawPayload };
    }

    // Unwrap common TikFinity envelope: { event: "gift", data: { ... } }
    const envelopeEvent = (
      rawPayload.event ||
      rawPayload.type ||
      rawPayload.eventType ||
      ''
    ).toString().toLowerCase();

    const data =
      rawPayload.data && typeof rawPayload.data === 'object'
        ? rawPayload.data
        : rawPayload.payload && typeof rawPayload.payload === 'object'
          ? rawPayload.payload
          : rawPayload;

    // Optional message-level deduplication when msgId / eventId exists
    const msgId = data.msgId || rawPayload.msgId || rawPayload.eventId || null;
    if (msgId && this._isDuplicateMsgId(String(msgId), now)) {
      return { type: 'ignored', reason: 'duplicate_msg_id', timestamp: now, raw: rawPayload };
    }

    const username = this._extractUsername(data, rawPayload);
    const avatarUrl = this._extractAvatar(data, rawPayload);

    // Determine normalized type
    const resolvedType = this._resolveType(envelopeEvent, data, rawPayload);

    if (resolvedType === 'gift') {
      const giftName = this._extractGiftName(data, rawPayload);
      const giftId = data.giftId ?? data.gift?.gift_id ?? rawPayload.giftId ?? null;
      const giftPictureUrl =
        data.giftPictureUrl ||
        data.gift?.icon?.url_list?.[0] ||
        data.gift?.image?.url_list?.[0] ||
        rawPayload.giftPictureUrl ||
        null;
      const repeatCount = Math.max(1, Number(data.repeatCount ?? data.repeat_count ?? rawPayload.repeatCount ?? 1));
      const unitCoins = Number(
        data.diamondCount ??
        data.coins ??
        data.gift?.diamond_count ??
        rawPayload.coins ??
        rawPayload.diamondCount ??
        0
      );
      const giftType = Number(data.giftType ?? data.gift?.gift_type ?? rawPayload.giftType ?? 0);
      const hasRepeatEndFlag = typeof data.repeatEnd === 'boolean' || typeof rawPayload.repeatEnd === 'boolean';
      const repeatEnd = hasRepeatEndFlag
        ? Boolean(data.repeatEnd ?? rawPayload.repeatEnd)
        : true;

      // Combo handling:
      // Streakable gifts (giftType === 1 or explicit repeatEnd === false) send updates as repeatCount increments,
      // then send repeatEnd: true at completion. We compute deltaRepeat so we never re-trigger the entire combo
      // or fire twice on repeatEnd.
      const comboKey = `${username.toLowerCase()}::${giftId ?? giftName.toLowerCase()}`;
      const comboEval = this._evaluateCombo(comboKey, repeatCount, repeatEnd, giftType, now);
      if (comboEval.ignore) {
        return {
          type: 'ignored',
          reason: comboEval.reason,
          username,
          giftName,
          repeatCount,
          repeatEnd,
          timestamp: now,
          raw: rawPayload
        };
      }

      const deltaRepeat = comboEval.deltaRepeat;
      const totalCoins = unitCoins * deltaRepeat;

      return {
        type: 'gift',
        username,
        avatarUrl,
        giftName,
        giftId,
        giftPictureUrl,
        coins: totalCoins,
        unitCoins,
        repeatCount: deltaRepeat,
        cumulativeRepeatCount: repeatCount,
        repeatEnd,
        timestamp: now,
        raw: rawPayload
      };
    }

    if (resolvedType === 'like') {
      const likeCount = Math.max(
        1,
        Number(data.likeCount ?? data.likes ?? data.count ?? rawPayload.likeCount ?? 1)
      );
      return {
        type: 'like',
        username,
        avatarUrl,
        likeCount,
        totalLikeCount: Number(data.totalLikeCount ?? 0),
        timestamp: now,
        raw: rawPayload
      };
    }

    if (resolvedType === 'comment') {
      const comment = String(
        data.comment ?? data.message ?? data.text ?? rawPayload.comment ?? ''
      ).trim();
      return {
        type: 'comment',
        username,
        avatarUrl,
        comment,
        timestamp: now,
        raw: rawPayload
      };
    }

    return {
      type: 'unknown',
      username,
      avatarUrl,
      rawEventName: envelopeEvent || 'unknown',
      timestamp: now,
      raw: rawPayload
    };
  }

  _resolveType(ev, data, raw) {
    if (ev.includes('gift') || data.giftName || data.giftId != null || raw.giftName) return 'gift';
    if (ev.includes('like') || ev.includes('tap') || data.likeCount != null || raw.likeCount != null) return 'like';
    if (ev.includes('chat') || ev.includes('comment') || data.comment != null || raw.comment != null) return 'comment';
    return 'unknown';
  }

  _extractUsername(data, raw) {
    return String(
      data.nickname ||
      data.uniqueId ||
      data.username ||
      data.user?.nickname ||
      data.user?.uniqueId ||
      raw.username ||
      raw.uniqueId ||
      raw.nickname ||
      'Spectator'
    ).trim() || 'Spectator';
  }

  _extractAvatar(data, raw) {
    return (
      data.profilePictureUrl ||
      data.avatarUrl ||
      data.user?.profilePictureUrl ||
      raw.avatarUrl ||
      null
    );
  }

  _extractGiftName(data, raw) {
    return String(
      data.giftName ||
      data.gift?.name ||
      raw.giftName ||
      'Gift'
    ).trim();
  }

  _isDuplicateMsgId(msgId, now) {
    const prev = this.recentEventIds.get(msgId);
    if (prev && now - prev < this.dedupeWindowMs) {
      return true;
    }
    this.recentEventIds.set(msgId, now);
    if (this.recentEventIds.size > 500) {
      const oldest = this.recentEventIds.keys().next().value;
      this.recentEventIds.delete(oldest);
    }
    return false;
  }

  _evaluateCombo(comboKey, repeatCount, repeatEnd, giftType, now) {
    const prev = this.comboState.get(comboKey);

    // Clean stale combo records older than 20s
    if (this.comboState.size > 300) {
      for (const [k, v] of this.comboState) {
        if (now - v.updatedAt > 20000) this.comboState.delete(k);
      }
    }

    // Active combo in progress (same combo sequence where repeatEnd was false)
    if (prev && !prev.completedAt && repeatCount >= prev.lastRepeatCount) {
      const delta = repeatCount - prev.lastRepeatCount;
      prev.lastRepeatCount = repeatCount;
      prev.updatedAt = now;
      if (repeatEnd) {
        prev.completedAt = now;
      }
      // If repeatEnd arrives with delta === 0 (final confirmation of already-counted ticks),
      // ignore duplicate execution so completed combo does not re-trigger!
      if (delta === 0 && repeatEnd) {
        return { ignore: true, reason: 'combo_already_counted', deltaRepeat: 0 };
      }
      return { ignore: false, deltaRepeat: Math.max(1, delta) };
    }

    // Suppress exact duplicate repeatEnd replay for a multi-tick streakable combo (>1)
    if (
      prev &&
      prev.completedAt &&
      prev.wasStreak &&
      repeatEnd &&
      repeatCount > 1 &&
      repeatCount === prev.lastRepeatCount &&
      now - prev.completedAt < this.dedupeWindowMs
    ) {
      return { ignore: true, reason: 'duplicate_repeat_end', deltaRepeat: 0 };
    }

    // New combo or standalone gift (allow repeated separate 1x gifts from same user)
    const isStreak = giftType === 1 || !repeatEnd;
    this.comboState.set(comboKey, {
      lastRepeatCount: repeatCount,
      completedAt: repeatEnd ? now : null,
      wasStreak: isStreak,
      updatedAt: now
    });

    return { ignore: false, deltaRepeat: repeatCount };
  }
}
