
import React, { useState, useEffect, useRef } from 'react';
import type { User } from '../types';
import { useStore } from '../store';
import { motion, AnimatePresence } from 'framer-motion';
import CryptoJS from 'crypto-js';
import LicenseGenerator from './LicenseGenerator';

// Fix for strict TypeScript environments where motion.div types might conflict
const MotionDiv = motion.div as any;

interface LoginScreenProps {
  onLogin: (user: User, remember: boolean) => void;
  users: User[];
  showToast: (message: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin, users = [], showToast }) => {
  const store = useStore();
  // Safe destructuring with fallbacks
  const { 
      playSound, 
      vibrate, 
      companySettings, 
      verifyCompanyRegistration, 
      registerNewCompany, 
      restoreBackup, 
      generatedLicenseKey, 
      clearGeneratedLicense, 
      deviceFingerprint 
  } = store;
  
  const [viewMode, setViewMode] = useState<'MANUAL' | 'GRID' | 'PIN' | 'REGISTER' | 'KEYGEN'>('MANUAL');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  
  const [companyId, setCompanyId] = useState('DEFAULT'); 
  const [manualUsername, setManualUsername] = useState('');
  const [manualPin, setManualPin] = useState('');
  const [pin, setPin] = useState(''); 
  
  const [regData, setRegData] = useState({
      companyName: '',
      rif: '',
      email: '',
      phone: '',
      username: '',
      pin: ''
  });
  
  const [isLoading, setIsLoading] = useState(false);
  
  // Estado para gestión de API BiometricManager (Android)
  const [isBioHardwareAvailable, setIsBioHardwareAvailable] = useState(false);
  
  // Dynamic Color State - Starts white/neutral, updates based on logo
  const [accentColor, setAccentColor] = useState<string>('255, 255, 255'); 
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Referencias para navegación de teclado
  const companyInputRef = useRef<HTMLInputElement>(null);
  const usernameInputRef = useRef<HTMLInputElement>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);
  
  // Ensure users is an array
  const safeUsers = Array.isArray(users) ? users : [];
  const visibleUsers = safeUsers.filter(u => u.roleName !== 'Administrador');

  // --- COLOR EXTRACTION LOGIC (Preserve Brand Identity) ---
  useEffect(() => {
      if (companySettings?.logo) {
          const img = new Image();
          img.crossOrigin = "Anonymous";
          img.src = companySettings.logo;
          img.onload = () => {
              try {
                  const canvas = document.createElement('canvas');
                  const ctx = canvas.getContext('2d');
                  canvas.width = 1;
                  canvas.height = 1;
                  if (ctx) {
                      ctx.drawImage(img, 0, 0, 1, 1);
                      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
                      setAccentColor(`${r}, ${g}, ${b}`);
                  }
              } catch (e) {
                  setAccentColor('255, 255, 255');
              }
          };
      }
  }, [companySettings?.logo]);

  useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
          if (viewMode !== 'PIN' || isLoading || !selectedUser) return;
          if (/^[0-9]$/.test(e.key)) { e.preventDefault(); handleNumPress(e.key); }
          if (e.key === 'Backspace') { e.preventDefault(); handleDeletePin(); }
          if (e.key === 'Escape') { e.preventDefault(); setViewMode('GRID'); setPin(''); }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewMode, pin, isLoading, selectedUser]);

  useEffect(() => {
    if (companySettings?.companyId) setCompanyId(companySettings.companyId);
    else { const savedCompany = localStorage.getItem('nexus_company_id'); if (savedCompany) setCompanyId(savedCompany); }
    
    const checkBiometricManager = async () => { 
        try { 
            if (window.PublicKeyCredential) { 
                const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); 
                setIsBioHardwareAvailable(available); 
            } else {
                setIsBioHardwareAvailable(false);
            }
        } catch (e) { 
            console.warn("Biometric check failed", e);
            setIsBioHardwareAvailable(false); 
        } 
    };
    checkBiometricManager();
  }, [companySettings]);

  const handleUserSelect = (user: User) => { setSelectedUser(user); setPin(''); setViewMode('PIN'); vibrate(10); };
  const handleNumPress = (num: string) => { if (isLoading) return; if (pin.length < 4) { const newPin = pin + num; setPin(newPin); vibrate(5); if (newPin.length === 4) { attemptLogin(selectedUser!, newPin); } } };
  const handleDeletePin = () => { setPin(prev => prev.slice(0, -1)); vibrate(5); };
  const verifyPin = (inputPin: string, storedPin: string) => { 
      if (inputPin === storedPin) return true; 
      try {
          const hashedInput = CryptoJS.SHA256(inputPin).toString(); 
          return hashedInput === storedPin; 
      } catch(e) {
          console.error("Crypto error", e);
          return false;
      }
  };

  const attemptLogin = async (user: User, inputPin: string) => {
      setIsLoading(true);
      const currentCompanyId = companyId || localStorage.getItem('nexus_company_id') || 'DEFAULT';
      const isValidCompany = await verifyCompanyRegistration(currentCompanyId);
      
      if (!isValidCompany) { showToast('Empresa no registrada o inactiva', 'ERROR'); playSound('ERROR'); setIsLoading(false); return; }

      setTimeout(() => {
          if (verifyPin(inputPin, user.pin)) {
              if (currentCompanyId) localStorage.setItem('nexus_company_id', currentCompanyId);
              playSound('SUCCESS');
              onLogin(user, true);
          } else {
              setPin(''); vibrate(100); playSound('ERROR'); showToast('PIN Incorrecto', 'ERROR'); setIsLoading(false);
          }
      }, 300);
  };

  const handleBiometricLogin = async () => {
      if (!isBioHardwareAvailable) { 
          showToast("Biometría no disponible (Sin Hardware)", "INFO"); 
          return; 
      }
      
      const usersWithBio = safeUsers.filter(u => u.biometricEnabled && u.biometricCredentialId);
      
      if (usersWithBio.length === 0) { 
          showToast("No hay huellas registradas. Configure en Ajustes.", "INFO"); 
          vibrate(50);
          return; 
      }

      try {
          const challenge = new Uint8Array(32); window.crypto.getRandomValues(challenge);
          
          const credential = await navigator.credentials.get({ 
              publicKey: { 
                  challenge, 
                  allowCredentials: usersWithBio.map(u => ({ 
                      id: Uint8Array.from(atob(u.biometricCredentialId!), c => c.charCodeAt(0)), 
                      type: 'public-key' 
                  })), 
                  userVerification: 'required' 
              } 
          }) as any;

          if (credential) {
              const credId = btoa(String.fromCharCode(...new Uint8Array(credential.rawId)));
              const user = usersWithBio.find(u => u.biometricCredentialId === credId);
              
              if (user) { 
                  playSound('SUCCESS'); 
                  onLogin(user, true); 
              } else { 
                  showToast("Huella no reconocida", "ERROR"); 
              }
          }
      } catch (e: any) { 
          if (e.name !== 'NotAllowedError') {
              console.error("Bio Error", e);
              showToast("Error de lectura biométrica", "ERROR"); 
          }
      }
  };

  const handleManualLogin = (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const targetUser = safeUsers.find(u => u.username.toLowerCase() === manualUsername.toLowerCase());
      if (targetUser) {
          attemptLogin(targetUser, manualPin);
      } else {
          showToast("Usuario no encontrado", "ERROR");
          vibrate(50);
          playSound('ERROR');
      }
  };

  const handleRegister = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!regData.companyName || !regData.rif || !regData.username || !regData.pin) { showToast('Todos los campos son obligatorios', 'ERROR'); return; }
      setIsLoading(true);
      const success = await registerNewCompany(regData);
      if (success) { showToast('Empresa registrada exitosamente', 'SUCCESS'); playSound('SUCCESS'); setCompanyId(regData.rif); } else { playSound('ERROR'); showToast('Error al registrar empresa', 'ERROR'); }
      setIsLoading(false);
  };

  const handleFileRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]; if (!file) return;
      const password = prompt("Ingrese la contraseña del respaldo:"); if (!password) return;
      const success = await restoreBackup(file, password); if(success) window.location.reload();
  };

  const closeLicenseModal = () => { clearGeneratedLicense(); setViewMode('MANUAL'); };
  
  // Safe device fingerprint display
  const displayId = deviceFingerprint ? deviceFingerprint : '...';

  if (viewMode === 'KEYGEN') {
      return <LicenseGenerator onBack={() => setViewMode('MANUAL')} />;
  }

  // --- FOCUS HELPERS ---
  const handleEnterKey = (e: React.KeyboardEvent, nextRef: React.RefObject<HTMLInputElement> | null, submit?: boolean) => {
      if (e.key === 'Enter') {
          e.preventDefault();
          if (nextRef && nextRef.current) {
              nextRef.current.focus();
          } else if (submit) {
              handleManualLogin();
          }
      }
  };

  return (
    <div className="h-screen w-full bg-black flex items-center justify-center relative overflow-hidden">
        
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
            <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-10 z-0"></div>
            <MotionDiv 
                animate={{ scale: [1, 1.2, 1], opacity: [0.2, 0.4, 0.2], rotate: [0, 20, 0] }}
                transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
                className="absolute -top-[20%] -left-[10%] w-[70%] h-[70%] rounded-full blur-[150px]"
                style={{ background: `radial-gradient(circle, rgba(${accentColor}, 0.3) 0%, rgba(0,0,0,0) 70%)` }}
            />
            <MotionDiv 
                animate={{ scale: [1, 1.3, 1], opacity: [0.1, 0.3, 0.1], rotate: [0, -20, 0] }}
                transition={{ duration: 12, repeat: Infinity, ease: "easeInOut", delay: 2 }}
                className="absolute -bottom-[20%] -right-[10%] w-[60%] h-[60%] rounded-full blur-[120px]"
                style={{ background: `radial-gradient(circle, rgba(${accentColor}, 0.2) 0%, rgba(0,0,0,0) 70%)` }}
            />
        </div>

        {/* DEVICE ID BUTTON - ENHANCED VISIBILITY */}
        <div className="absolute top-safe-offset right-4 z-50">
            <button 
                onClick={() => { 
                    if(deviceFingerprint) { 
                        navigator.clipboard.writeText(deviceFingerprint); 
                        showToast("ID Copiado: " + deviceFingerprint, "SUCCESS"); 
                        vibrate(50);
                    } 
                }} 
                className="text-xs text-white/80 hover:text-white uppercase font-bold tracking-widest transition-all flex items-center gap-2 bg-white/10 px-4 py-2 rounded-full backdrop-blur-md hover:bg-white/20 border border-white/10 shadow-lg active:scale-95"
                title="Toca para copiar ID"
            >
                <span className="material-icons text-sm">fingerprint</span> 
                <span>ID: {displayId.slice(0, 8)}...</span>
            </button>
        </div>

        <input type="file" ref={fileInputRef} className="hidden" accept=".nexus" onChange={handleFileRestore} />

        <div className="relative z-10 w-full max-w-sm px-6">
            
            <AnimatePresence>
                {generatedLicenseKey && (
                    <div className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-6 backdrop-blur-md">
                        <MotionDiv initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-3xl p-6 shadow-2xl w-full max-w-sm text-center">
                            <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
                                <span className="material-icons text-3xl text-emerald-600">verified</span>
                            </div>
                            <h3 className="text-xl font-black text-slate-800 mb-2">¡Pago Aprobado!</h3>
                            <div className="bg-slate-100 p-4 rounded-xl mb-4 border border-slate-200">
                                <code className="text-xs font-mono font-black text-slate-800 break-all">{generatedLicenseKey}</code>
                            </div>
                            <button onClick={closeLicenseModal} className="w-full py-3 bg-indigo-600 text-white font-bold rounded-xl text-xs uppercase shadow-lg">Comenzar</button>
                        </MotionDiv>
                    </div>
                )}
            </AnimatePresence>

            <div className="text-center mb-10 relative group">
                <div 
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 rounded-full blur-[50px] opacity-40 animate-pulse"
                    style={{ backgroundColor: `rgba(${accentColor}, 0.5)` }}
                ></div>
                
                <div className="relative inline-block">
                    <div 
                        className="w-36 h-36 bg-black/80 backdrop-blur-xl rounded-full flex items-center justify-center mx-auto mb-6 shadow-2xl relative z-10 overflow-hidden transition-all duration-700 group-hover:scale-105"
                        style={{ border: `2px solid rgba(${accentColor}, 0.5)`, boxShadow: `0 0 30px -5px rgba(${accentColor}, 0.3)` }}
                    >
                        {companySettings?.logo ? (
                            <img src={companySettings.logo} className="w-full h-full object-cover p-1 rounded-full" alt="Company Logo" />
                        ) : (
                            <div className="flex flex-col items-center justify-center text-white/80">
                                <span className="material-icons text-6xl" style={{ color: `rgb(${accentColor})` }}>storefront</span>
                            </div>
                        )}
                    </div>
                </div>

                <h1 className="text-4xl font-black text-white tracking-widest drop-shadow-lg mb-2 relative z-10">
                    {companySettings?.name || 'NEXUS'}
                </h1>
                <p className="text-white/60 text-xs font-bold uppercase tracking-[0.4em] flex items-center justify-center gap-2 relative z-10">
                    {companySettings?.slogan || 'SISTEMA INTELIGENTE'}
                </p>
            </div>

            <AnimatePresence mode="wait">
                
                {viewMode === 'MANUAL' && (
                    <MotionDiv 
                        key="manual"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -20 }}
                        className="bg-white/5 backdrop-blur-xl border border-white/10 p-6 rounded-[2rem] shadow-2xl relative z-20"
                    >
                        <form onSubmit={handleManualLogin} className="space-y-4">
                            <div className="relative">
                                <span className="material-icons absolute left-4 top-3.5 text-white/50 text-sm">business</span>
                                <input 
                                    ref={companyInputRef}
                                    placeholder="ID Empresa" 
                                    value={companyId} 
                                    onChange={e => setCompanyId(e.target.value)} 
                                    className="w-full bg-black/50 text-white placeholder-white/30 pl-10 p-3 rounded-xl outline-none border border-white/10 focus:border-white/30 transition-all text-sm font-medium focus:bg-black/70" 
                                    enterKeyHint="next"
                                    onKeyDown={(e) => handleEnterKey(e, usernameInputRef)}
                                />
                            </div>
                            <div className="relative">
                                <span className="material-icons absolute left-4 top-3.5 text-white/50 text-sm">person</span>
                                <input 
                                    ref={usernameInputRef}
                                    placeholder="Usuario" 
                                    value={manualUsername} 
                                    onChange={e => setManualUsername(e.target.value)} 
                                    className="w-full bg-black/50 text-white placeholder-white/30 pl-10 p-3 rounded-xl outline-none border border-white/10 focus:border-white/30 transition-all text-sm font-medium focus:bg-black/70" 
                                    enterKeyHint="next"
                                    onKeyDown={(e) => handleEnterKey(e, pinInputRef)}
                                />
                            </div>
                            <div className="relative">
                                <span className="material-icons absolute left-4 top-3.5 text-white/50 text-sm">lock</span>
                                <input 
                                    ref={pinInputRef}
                                    type="password" 
                                    inputMode="numeric"
                                    placeholder="PIN" 
                                    value={manualPin} 
                                    onChange={e => setManualPin(e.target.value)} 
                                    className="w-full bg-black/50 text-white placeholder-white/30 pl-10 p-3 rounded-xl outline-none border border-white/10 focus:border-white/30 transition-all text-sm font-medium focus:bg-black/70" 
                                    enterKeyHint="done"
                                    onKeyDown={(e) => handleEnterKey(e, null, true)}
                                />
                            </div>
                            
                            <div className="flex gap-2">
                                <button 
                                    disabled={isLoading} 
                                    className="flex-1 text-black font-black py-3.5 rounded-xl uppercase tracking-widest text-xs shadow-lg transition-all active:scale-95 flex items-center justify-center gap-2 hover:brightness-110"
                                    style={{ backgroundColor: `rgb(${accentColor})`, boxShadow: `0 0 20px -5px rgba(${accentColor}, 0.5)` }}
                                >
                                    {isLoading ? <span className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin"></span> : 'Entrar'}
                                </button>
                                {isBioHardwareAvailable && (
                                    <button type="button" onClick={handleBiometricLogin} className="w-12 bg-white/10 hover:bg-white/20 text-white rounded-xl flex items-center justify-center transition-all active:scale-95 border border-white/10" title="Acceso Biométrico">
                                        <span className="material-icons text-xl">fingerprint</span>
                                    </button>
                                )}
                            </div>
                        </form>

                        <div className="mt-6 flex flex-col gap-3">
                            {visibleUsers.length > 0 && (
                                <button onClick={() => setViewMode('GRID')} className="w-full py-3 rounded-xl border border-white/10 text-white/70 hover:bg-white/10 hover:text-white font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2">
                                    <span className="material-icons text-sm">apps</span> Acceso Rápido
                                </button>
                            )}
                            <div className="flex gap-3">
                                <button onClick={() => setViewMode('REGISTER')} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-emerald-400 font-bold text-[10px] uppercase transition-all">
                                    Nueva Empresa
                                </button>
                                <button onClick={() => fileInputRef.current?.click()} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-blue-400 font-bold text-[10px] uppercase transition-all">
                                    Restaurar
                                </button>
                            </div>
                            <button onClick={() => setViewMode('KEYGEN')} className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/40 hover:text-white/80 font-bold text-[10px] uppercase transition-all flex items-center justify-center gap-2">
                                <span className="material-icons text-xs">vpn_key</span> Generar Llave (Demo)
                            </button>
                        </div>
                    </MotionDiv>
                )}

                {viewMode === 'GRID' && (
                    <MotionDiv key="grid" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="grid grid-cols-2 gap-4 max-h-[60vh] overflow-y-auto p-1 custom-scrollbar">
                        {visibleUsers.map(user => (
                            <div key={user.id} onClick={() => handleUserSelect(user)} className="bg-white/5 hover:bg-white/10 backdrop-blur-md border border-white/10 p-4 rounded-3xl flex flex-col items-center justify-center cursor-pointer transition-all active:scale-95 aspect-square group">
                                <div className="w-12 h-12 rounded-full flex items-center justify-center text-black font-bold text-xl mb-3 shadow-lg group-hover:scale-110 transition-all" style={{ backgroundColor: `rgb(${accentColor})` }}>
                                    {user.username.charAt(0).toUpperCase()}
                                </div>
                                <p className="text-white font-bold text-sm truncate w-full text-center">{user.username}</p>
                                <p className="text-white/50 text-[10px] uppercase font-bold">{user.roleName}</p>
                            </div>
                        ))}
                        <button onClick={() => setViewMode('MANUAL')} className="bg-white/5 hover:bg-white/10 border border-white/10 p-4 rounded-3xl flex flex-col items-center justify-center cursor-pointer transition-all active:scale-95 aspect-square text-white/50 hover:text-white">
                            <span className="material-icons text-3xl mb-1">admin_panel_settings</span>
                            <span className="text-[10px] font-bold uppercase">Admin</span>
                        </button>
                    </MotionDiv>
                )}

                {viewMode === 'PIN' && selectedUser && (
                    <MotionDiv key="pin" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="bg-white/5 backdrop-blur-xl border border-white/10 p-6 rounded-[2.5rem] shadow-2xl text-center">
                        <div className="mb-6">
                            <h3 className="text-white font-bold text-xl mb-1">{selectedUser.fullName}</h3>
                            <p className="text-white/60 text-xs font-bold uppercase tracking-widest">{selectedUser.roleName}</p>
                        </div>
                        <div className="flex justify-center gap-4 mb-8">
                            {[0, 1, 2, 3].map(i => (
                                <div key={i} className={`w-4 h-4 rounded-full transition-all duration-300 ${i < pin.length ? 'scale-110 shadow-[0_0_10px_rgba(255,255,255,0.5)]' : 'bg-white/20'}`} style={{ backgroundColor: i < pin.length ? `rgb(${accentColor})` : undefined }}></div>
                            ))}
                        </div>
                        <div className="grid grid-cols-3 gap-4 mb-6">
                            {[1,2,3,4,5,6,7,8,9].map(num => (
                                <button key={num} onClick={() => handleNumPress(num.toString())} className="w-16 h-16 rounded-2xl bg-white/5 hover:bg-white/20 text-white text-2xl font-bold transition-all active:scale-95 border border-white/5">{num}</button>
                            ))}
                            <button onClick={() => { setViewMode('GRID'); setPin(''); }} className="w-16 h-16 rounded-2xl bg-red-500/20 text-red-400 flex items-center justify-center hover:bg-red-500/40 active:scale-95 border border-red-500/20"><span className="material-icons">arrow_back</span></button>
                            <button onClick={() => handleNumPress('0')} className="w-16 h-16 rounded-2xl bg-white/5 hover:bg-white/20 text-white text-2xl font-bold transition-all active:scale-95 border border-white/5">0</button>
                            <button onClick={handleDeletePin} className="w-16 h-16 rounded-2xl bg-white/5 hover:bg-white/20 text-white flex items-center justify-center active:scale-95 border border-white/5"><span className="material-icons">backspace</span></button>
                        </div>
                    </MotionDiv>
                )}

            </AnimatePresence>

            <div className="mt-8 text-center relative z-10">
                <p className="text-white/20 text-[10px] uppercase font-bold tracking-[0.2em] hover:text-white/40 transition-colors">v1.0.3 • NEXUS</p>
            </div>
        </div>
    </div>
  );
};

export default LoginScreen;
