import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Reads a message aloud with VoiceOver when it appears or changes (R18: every
 * screen can be completed with VoiceOver). TalkBack already reads text marked
 * accessibilityLiveRegion, so Android is left to that and never hears it twice.
 */
export function useAnnounce(message: string | null | undefined): void {
  useEffect(() => {
    if (message && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}
