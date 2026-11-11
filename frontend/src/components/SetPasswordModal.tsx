import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { Button, Input, Modal } from './ui';

// Modal de creación y actualización de contraseña local corporativa
export const SetPasswordModal: React.FC = () => {
  const {
    user,
    isPasswordModalOpen,
    mandatoryPasswordSetup,
    submitting,
    savePassword,
    closePasswordModal,
  } = useAuthStore();

  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const requiresCurrentPassword = Boolean(
    user?.has_password && user?.auth_method !== 'google'
  );

  useEffect(() => {
    if (isPasswordModalOpen) {
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [isPasswordModalOpen]);

  if (!isPasswordModalOpen || !user) return null;

  const initials = (user.nombre || user.email || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  // Valida y envía el formulario de cambio o creación de contraseña
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (password.length < 8) {
      setErrorMsg('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('La confirmación de contraseña no coincide.');
      return;
    }

    if (requiresCurrentPassword && !currentPassword) {
      setErrorMsg('Debes ingresar tu contraseña actual para confirmar el cambio.');
      return;
    }

    try {
      await savePassword(
        password,
        confirmPassword,
        requiresCurrentPassword ? currentPassword : undefined
      );
      setSuccessMsg('Contraseña configurada exitosamente.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'No fue posible actualizar la contraseña.');
    }
  };

  return (
    <Modal
      isOpen={isPasswordModalOpen}
      onClose={closePasswordModal}
      closable={!mandatoryPasswordSetup}
      maxWidthClass="max-w-md"
      title={
        mandatoryPasswordSetup || !user.has_password
          ? 'Configura tu contraseña en ANSLINKS'
          : 'Actualizar contraseña de acceso'
      }
      subtitle={
        mandatoryPasswordSetup || !user.has_password
          ? 'Primer ingreso detectado vía Google Workspace'
          : 'Autenticación híbrida corporativa'
      }
      icon={
        <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-600 dark:text-sky-400">
          <KeyRound className="w-4 h-4" />
        </div>
      }
      bodyClassName="p-6"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          {user.foto_url ? (
            <img
              src={user.foto_url}
              alt={user.nombre}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover border border-sky-500/40 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-sky-600 to-blue-700 text-white font-bold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{user.nombre}</div>
            <div className="text-[11px] text-blue-600 dark:text-sky-400 font-mono truncate">{user.email}</div>
            {user.cargo && (
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{user.cargo}</div>
            )}
          </div>
        </div>

        {(mandatoryPasswordSetup || !user.has_password) && (
          <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              Crea una contraseña local para que en tus próximos ingresos puedas entrar tanto con{' '}
              <strong>Google</strong> como directamente con tu <strong>correo corporativo y contraseña</strong>.
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {requiresCurrentPassword && (
          <Input
            type={showCurrent ? 'text' : 'password'}
            required
            label="Contraseña actual"
            labelClassName="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Ingresa tu contraseña actual"
            leftElement={<Lock className="w-4 h-4 text-slate-500" />}
            rightElement={
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setShowCurrent((p) => !p)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                tabIndex={-1}
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </Button>
            }
            className="py-2 text-sm rounded-xl"
          />
        )}

        <Input
          type={showNew ? 'text' : 'password'}
          required
          minLength={8}
          label={
            <>
              Nueva contraseña <span className="text-slate-500 font-normal">(mín. 8 caracteres)</span>
            </>
          }
          labelClassName="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mínimo 8 caracteres"
          leftElement={<Lock className="w-4 h-4 text-slate-500" />}
          rightElement={
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setShowNew((p) => !p)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              tabIndex={-1}
            >
              {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </Button>
          }
          className="py-2 text-sm rounded-xl"
        />

        <Input
          type={showConfirm ? 'text' : 'password'}
          required
          minLength={8}
          label="Confirmar nueva contraseña"
          labelClassName="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Repite la contraseña"
          leftElement={<Lock className="w-4 h-4 text-slate-500" />}
          rightElement={
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setShowConfirm((p) => !p)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              tabIndex={-1}
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </Button>
          }
          className="py-2 text-sm rounded-xl"
        />

        <div className="pt-2 flex items-center justify-end gap-2">
          {!mandatoryPasswordSetup && (
            <Button
              variant="secondary"
              size="sm"
              onClick={closePasswordModal}
              disabled={submitting}
            >
              Cancelar
            </Button>
          )}

          <Button
            variant="primary"
            size="sm"
            type="submit"
            isLoading={submitting}
            loadingText="Guardando..."
            disabled={password.length < 8 || password !== confirmPassword}
          >
            Guardar Contraseña
          </Button>
        </div>
      </form>
    </Modal>
  );
};
