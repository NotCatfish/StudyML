import React, { useState, useEffect } from 'react';
import { X, Lock } from 'lucide-react';
import { LLMProvider } from '../types';
import { saveEncryptedKey, loadDecryptedKey, deleteStoredKey, hasStoredKey } from '../services/vault';

interface KeyVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  hasStoredKey: boolean;
  activeProvider: LLMProvider;
  onKeyUnlocked: (key: string, provider: LLMProvider) => void;
  onKeyLocked: () => void;
}

export const KeyVaultModal: React.FC<KeyVaultModalProps> = ({
  isOpen,
  onClose,
  hasStoredKey: initialHasStoredKey,
  activeProvider,
  onKeyUnlocked,
  onKeyLocked,
}) => {
  const [provider, setProvider] = useState<LLMProvider>(activeProvider);
  const [apiKey, setApiKey] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<boolean>(initialHasStoredKey);

  useEffect(() => {
    if (isOpen) {
      hasStoredKey(provider).then((exists) => {
        setHasKey(exists);
      });
      setErrorMsg(null);
      setPassword('');
      setApiKey('');
    }
  }, [provider, isOpen]);

  if (!isOpen) return null;

  const handleSaveAndUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!hasKey) {
      if (!password || password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
        return;
      }
      if (!/[A-Za-z]/.test(password) || !/[0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
        setErrorMsg('Password must contain both letters and numbers or special characters.');
        return;
      }
    } else {
      if (!password) {
        setErrorMsg('Please enter your vault password.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      if (hasKey) {
        // Unlock existing key using password
        const decrypted = await loadDecryptedKey(provider, password);
        onKeyUnlocked(decrypted, provider);
        onClose();
      } else {
        // First time setup: require API key and password
        if (!apiKey.trim()) {
          setErrorMsg('Please enter your API key.');
          setIsSubmitting(false);
          return;
        }
        await saveEncryptedKey(provider, apiKey.trim(), password);
        onKeyUnlocked(apiKey.trim(), provider);
        setApiKey('');
        setPassword('');
        onClose();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to authenticate vault.';
      setErrorMsg(msg.includes('passphrase') || msg.includes('password') ? 'Incorrect password or corrupted key.' : msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (confirm(`Remove stored encrypted key for ${provider.toUpperCase()}?`)) {
      await deleteStoredKey(provider);
      setHasKey(false);
      setPassword('');
      setApiKey('');
      onKeyLocked();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
      <div className="bg-zinc-950/95 border border-zinc-800/90 rounded-2xl max-w-md w-full p-6 shadow-[0_25px_60px_rgba(0,0,0,0.95),0_0_30px_rgba(250,204,21,0.06)] relative text-zinc-100 font-sans backdrop-blur-xl">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-zinc-800/80">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-yellow-400/10 border border-yellow-400/30 flex items-center justify-center text-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.2)]">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-zinc-100 tracking-tight">API Key Vault</h3>
              <p className="text-[10px] text-zinc-500 font-mono">Zero-leakage client-side AES-GCM encryption</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-500 hover:text-zinc-300 p-1 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Provider Switcher */}
        <div className="space-y-1.5 my-4">
          <label className="text-[11px] font-mono uppercase tracking-wider text-yellow-400/80">LLM Provider</label>
          <div className="grid grid-cols-3 gap-1.5 bg-zinc-900/60 p-1 rounded-xl border border-zinc-800/80">
            {(['gemini', 'groq', 'openai'] as LLMProvider[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setProvider(p)}
                className={`py-1.5 text-xs font-mono font-medium rounded-lg uppercase tracking-wide transition-all ${
                  provider === p
                    ? 'bg-yellow-400/15 border border-yellow-400/40 text-yellow-300 shadow-[0_0_10px_rgba(250,204,21,0.15)] font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSaveAndUnlock} className="space-y-4">
          {/* If no key stored: show API Key input */}
          {!hasKey && (
            <div>
              <label className="block text-[11px] font-mono text-zinc-400 mb-1">
                API Key
              </label>
              <input
                type="password"
                required
                placeholder={`Enter your ${provider} API key`}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 hover:border-zinc-700 focus:border-yellow-400/70 focus:ring-1 focus:ring-yellow-400/20 rounded-lg px-3 py-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none font-mono transition-colors"
              />
            </div>
          )}

          {/* Password Input: Always shown */}
          <div>
            <label className="block text-[11px] font-mono text-zinc-400 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              autoFocus
              placeholder={hasKey ? 'Enter password to unlock' : 'Create strong password (min 8 chars, letters & numbers)'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 hover:border-zinc-700 focus:border-yellow-400/70 focus:ring-1 focus:ring-yellow-400/20 rounded-lg px-3 py-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none font-mono transition-colors"
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-900/40 text-xs text-rose-300 font-mono">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            {hasKey ? (
              <button
                type="button"
                onClick={handleDelete}
                className="text-xs text-zinc-500 hover:text-rose-400 transition-colors font-mono"
              >
                Delete Key
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors font-mono"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-1.5 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 hover:to-amber-400 text-zinc-950 font-bold text-xs rounded-lg transition-all shadow-[0_0_15px_rgba(250,204,21,0.3)] disabled:opacity-50 font-mono"
              >
                {isSubmitting ? 'Deriving...' : hasKey ? 'Unlock Vault' : 'Save & Unlock'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
