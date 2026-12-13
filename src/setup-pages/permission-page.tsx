import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, Text, View, useColorScheme } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import UniversalButton from '../universalbutton';
import SetupShell, { type SetupPageProps } from './setup-shell';
import {
  enableBackgroundDownloads,
  readSetupPermissions,
  requestDownloadNotifications,
  type SetupPermissionStatus,
} from './setup-permissions';

const PERMISSIONS = [
  {
    key: 'notifications',
    title: 'Live Notifications',
    description: 'See model download progress and completion.',
    action: 'Allow',
    onPress: requestDownloadNotifications,
    color: '#F04452',
    symbol: 'M9 18h6m-5 3h4m-7-3h10l-1.5-2.5V10a3.5 3.5 0 0 0-7 0v5.5L7 18Zm5-11.5V5',
  },
  {
    key: 'backgroundDownloads',
    title: 'Background Downloads',
    description: 'Let Rivo continue model downloads when you switch apps.',
    action: 'Enable',
    onPress: enableBackgroundDownloads,
    color: '#007AFF',
    symbol: 'M12 4v11m-4-4 4 4 4-4M5 17v3h14v-3',
  },
  {
    key: 'backgroundWork',
    title: 'Background App Work',
    description: 'Allow background tasks in Rivo’s battery settings.',
    action: 'Settings',
    onPress: Linking.openSettings,
    color: '#34A853',
    symbol: 'M20 10a8 8 0 0 0-13.3-4L4 9m0-5v5h5m-5 5a8 8 0 0 0 13.3 4L20 15m-5 0h5v5',
  },
] as const;

export default function PermissionPage(props: SetupPageProps) {
  const isDark = useColorScheme() === 'dark';
  const [status, setStatus] = useState<SetupPermissionStatus | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const actionInProgress = useRef(false);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const permissions = await readSetupPermissions();
      if (id === requestId.current) {
        setStatus(permissions);
        setError('');
      }
      return permissions;
    } catch (cause) {
      if (id === requestId.current) {
        setStatus(null);
        setError(cause instanceof Error ? cause.message : 'Could not check permissions.');
      }
      return null;
    }
  }, []);

  useEffect(() => {
    void refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      requestId.current += 1;
      subscription.remove();
    };
  }, [refresh]);

  const perform = async (action: () => void | Promise<void>) => {
    if (actionInProgress.current) return;
    actionInProgress.current = true;
    setPending(true);
    try {
      await action();
      await refresh();
    } catch {
      setError('Could not change this setting. Try again.');
    } finally {
      actionInProgress.current = false;
      setPending(false);
    }
  };

  const canContinue = (permissions: SetupPermissionStatus | null) =>
    Boolean(permissions && PERMISSIONS.every(({ key }) => permissions[key] !== false));

  const handleNext = async () => {
    if (actionInProgress.current) return;
    actionInProgress.current = true;
    setPending(true);
    try {
      if (canContinue(await refresh())) props.onNext();
    } finally {
      actionInProgress.current = false;
      setPending(false);
    }
  };

  return (
    <SetupShell
      {...props}
      step={2}
      totalSteps={6}
      title="Permissions"
      subtitle="Set up notifications and background activity."
      nextDisabled={pending || !canContinue(status)}
      onNext={handleNext}
      icon={
        <Svg width={116} height={116} viewBox="0 0 116 116" accessible={false}>
          <Rect x={22} y={22} width={72} height={72} rx={17} fill="#007AFF" />
          <Path
            d="M58 39c5 3.5 10.5 5.5 16 6.5v11.3c0 10-6.8 17-16 21-9.2-4-16-11-16-21V45.5c5.5-1 11-3 16-6.5Z"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <Path
            d="M54 57v-3a4 4 0 0 1 8 0v3"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={2.5}
          />
          <Rect x={51.5} y={56.5} width={13} height={10} rx={2} fill="#FFFFFF" />
        </Svg>
      }
    >
      <View style={[styles.group, isDark && styles.groupDark]}>
        {PERMISSIONS.map(({ key, title, description, action, onPress, color, symbol }, index) => {
          const allowed = status?.[key] === true;
          const unavailable = Platform.OS !== 'android' && key !== 'backgroundDownloads';
          const canManage = key !== 'backgroundDownloads';
          const buttonLabel = allowed ? 'On' : action;
          const buttonAction = allowed ? Linking.openSettings : onPress;
          return (
            <View
              key={key}
              style={[
                styles.row,
                index > 0 && styles.divider,
                index > 0 && isDark && styles.dividerDark,
              ]}
            >
              <View style={[styles.tile, { backgroundColor: color }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                  <Path
                    d={symbol}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={1.9}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>
              <View style={styles.copy}>
                <Text style={[styles.title, isDark && styles.titleDark]}>{title}</Text>
                <Text style={[styles.description, isDark && styles.descriptionDark]}>
                  {description}
                </Text>
                {unavailable ? (
                  <Text style={[styles.description, isDark && styles.descriptionDark]}>
                    Android only
                  </Text>
                ) : null}
              </View>
              {unavailable ? null : (
                <UniversalButton
                  onPress={() => void perform(buttonAction)}
                  accessibilityRole="button"
                  accessibilityLabel={allowed && canManage ? `Manage ${title}, on` : `${title}, ${buttonLabel}`}
                  disabled={pending || (allowed && !canManage)}
                  style={[
                    styles.action,
                    isDark && styles.actionDark,
                    allowed && (isDark ? styles.activeDark : styles.active),
                  ]}
                >
                  {allowed ? (
                    <Svg width={13} height={13} viewBox="0 0 16 16" accessible={false}>
                      <Path
                        d="m3 8 3 3 7-7"
                        fill="none"
                        stroke={isDark ? '#75DC9D' : '#16753A'}
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  ) : null}
                  <Text
                    style={[
                      styles.actionLabel,
                      isDark && styles.actionLabelDark,
                      allowed && (isDark ? styles.allowedDark : styles.allowed),
                    ]}
                  >
                    {buttonLabel}
                  </Text>
                </UniversalButton>
              )}
            </View>
          );
        })}
      </View>
      {error ? (
        <UniversalButton onPress={() => void refresh()} accessibilityRole="button">
          <Text accessibilityLiveRegion="polite" style={[styles.description, isDark && styles.descriptionDark]}>
            {error} Tap to retry.
          </Text>
        </UniversalButton>
      ) : null}
    </SetupShell>
  );
}

const styles = StyleSheet.create({
  group: {
    backgroundColor: '#F2F2F7',
    borderRadius: 18,
    paddingHorizontal: 12,
  },
  groupDark: {
    backgroundColor: '#162A30',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    gap: 10,
    paddingVertical: 9,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#D1D1D6',
  },
  dividerDark: {
    borderTopColor: '#334850',
  },
  tile: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 3,
  },
  title: {
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '600',
  },
  titleDark: {
    color: '#F8FAFC',
  },
  description: {
    color: '#526277',
    fontSize: 12,
    lineHeight: 17,
  },
  descriptionDark: {
    color: '#AEBED0',
  },
  action: {
    minHeight: 44,
    minWidth: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 22,
    backgroundColor: '#E0ECFF',
  },
  actionDark: {
    backgroundColor: '#193D58',
  },
  actionLabel: {
    color: '#005CBD',
    fontSize: 13,
    fontWeight: '600',
  },
  actionLabelDark: {
    color: '#92C5FF',
  },
  active: {
    backgroundColor: '#E0F3E6',
  },
  activeDark: {
    backgroundColor: '#1E3B2D',
  },
  allowed: {
    color: '#16753A',
  },
  allowedDark: {
    color: '#75DC9D',
  },
});
