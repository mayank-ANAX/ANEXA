import React, { useEffect, useState } from 'react';
import { Download, Share2, Wifi, WifiOff } from 'lucide-react';
import { Button, Modal } from './ui';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean(nav.standalone)
  );
}

function isIOSDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandaloneMode());
  const [isIOS, setIsIOS] = useState<boolean>(() => isIOSDevice());

  useEffect(() => {
    setInstalled(isStandaloneMode());
    setIsIOS(isIOSDevice());

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<'accepted' | 'dismissed' | 'ios' | 'unavailable'> => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
        setDeferredPrompt(null);
      }
      return choice.outcome;
    }
    if (isIOS && !installed) return 'ios';
    return 'unavailable';
  };

  return {
    installed,
    isIOS,
    canPrompt: Boolean(deferredPrompt),
    canShowInstall: !installed && (Boolean(deferredPrompt) || isIOS),
    promptInstall,
  };
}

export function PWAInstallButton({
  variant = 'ghost',
  size = 'sm',
  label = 'Install App',
  showAlwaysInSettings = false,
  className = '',
}: {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  showAlwaysInSettings?: boolean;
  className?: string;
}) {
  const { installed, canShowInstall, isIOS, canPrompt, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (installed && !showAlwaysInSettings) return null;
  if (!canShowInstall && !showAlwaysInSettings) return null;

  if (installed && showAlwaysInSettings) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D9488] dark:text-[#2DD4BF]">
        Installed on this device
      </span>
    );
  }

  const handleClick = async () => {
    const result = await promptInstall();
    if (result === 'ios' || result === 'unavailable') {
      setGuideOpen(true);
    }
  };

  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() => void handleClick()}
        className={className}
        aria-label={label}
      >
        <Download className="w-3.5 h-3.5" />
        <span>{label}</span>
      </Button>

      <Modal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        title="Install ANEXA"
        description="Add ANEXA to your home screen or desktop for faster access."
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm text-[#475569] dark:text-[#CBD5E1]">
          {isIOS ? (
            <ol className="space-y-3 list-decimal list-inside">
              <li>
                Tap the <strong className="text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-1">Share <Share2 className="w-3.5 h-3.5 inline" /></strong> button in Safari.
              </li>
              <li>
                Scroll down and choose <strong className="text-[#0F172A] dark:text-[#F8FAFC]">Add to Home Screen</strong>.
              </li>
              <li>
                Confirm by tapping <strong className="text-[#0F172A] dark:text-[#F8FAFC]">Add</strong>.
              </li>
            </ol>
          ) : canPrompt ? (
            <p>Click Install App again to confirm your browser&apos;s installation prompt.</p>
          ) : (
            <div className="space-y-2">
              <p>
                Open your browser&apos;s menu and choose <strong className="text-[#0F172A] dark:text-[#F8FAFC]">Install ANEXA</strong> or <strong className="text-[#0F172A] dark:text-[#F8FAFC]">Add to Home Screen</strong>.
              </p>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Direct installation prompts require a supported browser (Chrome, Edge, or Safari on iOS) in a secure context.
              </p>
            </div>
          )}
          <div className="pt-2 border-t glass-divider flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setGuideOpen(false)}>
              Got it
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return online;
}

export function ConnectionStatusBanner() {
  const online = useOnlineStatus();
  const [showReconnected, setShowReconnected] = useState(false);
  const wasOffline = React.useRef(false);

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      setShowReconnected(false);
    } else if (wasOffline.current) {
      wasOffline.current = false;
      setShowReconnected(true);
      const t = window.setTimeout(() => setShowReconnected(false), 3500);
      return () => window.clearTimeout(t);
    }
  }, [online]);

  if (online && !showReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl border shadow-lg backdrop-blur-xl flex items-center gap-2.5 text-xs font-medium transition-all ${
        !online
          ? 'bg-[#0F172A]/95 text-[#FCA5A5] border-[#DC2626]/45'
          : 'bg-[#0F172A]/95 text-[#5EEAD4] border-[#0D9488]/45'
      }`}
    >
      {!online ? (
        <>
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>You are offline. Live updates and saving are paused until reconnected.</span>
        </>
      ) : (
        <>
          <Wifi className="w-4 h-4 shrink-0" />
          <span>Back online. You can continue working normally.</span>
        </>
      )}
    </div>
  );
}
