import React, { useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { updatePassword, reauthenticateWithCredential, EmailAuthProvider } from 'firebase/auth';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, storage } from '../firebase';
import { User, Mail, Shield, Key, LogOut, Camera, Save, X, ZoomIn, ZoomOut } from 'lucide-react';
import Cropper from 'react-easy-crop';
import getCroppedImg from '../utils/cropImage';

export default function Profile() {
  const { user, logout, updateUser } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  React.useEffect(() => {
    if (user?.name && !isEditing) {
      setName(user.name);
    }
  }, [user?.name, isEditing]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
  const [isCropping, setIsCropping] = useState(false);

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateUser({ name });
      setIsEditing(false);
      setMessage({ type: 'success', text: 'Perfil atualizado com sucesso!' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } catch (error) {
      setMessage({ type: 'error', text: 'Erro ao atualizar perfil.' });
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !auth.currentUser) return;

    // Check file size (limit to 5MB before cropping)
    if (file.size > 5 * 1024 * 1024) {
      setMessage({ type: 'error', text: 'A imagem deve ter no máximo 5MB.' });
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setImageSrc(reader.result as string);
      setIsCropping(true);
    };
    reader.readAsDataURL(file);
    
    // Reset file input so the same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const onCropComplete = React.useCallback((croppedArea: any, croppedAreaPixels: any) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const handleCropSave = async () => {
    if (!imageSrc || !croppedAreaPixels) return;
    
    setUploading(true);
    try {
      const croppedImageBase64 = await getCroppedImg(imageSrc, croppedAreaPixels);
      if (!croppedImageBase64) throw new Error('Failed to crop image');
      
      // Check if cropped image is under 500KB
      const sizeInBytes = Math.round((croppedImageBase64.length * 3) / 4);
      if (sizeInBytes > 500 * 1024) {
        setMessage({ type: 'error', text: 'A imagem recortada ficou muito grande. Tente outra imagem.' });
        setUploading(false);
        setIsCropping(false);
        return;
      }

      await updateUser({ avatar: croppedImageBase64 });
      setMessage({ type: 'success', text: 'Foto atualizada com sucesso!' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
      setIsCropping(false);
      setImageSrc(null);
    } catch (error) {
      console.error(error);
      setMessage({ type: 'error', text: 'Erro ao atualizar foto.' });
    } finally {
      setUploading(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !auth.currentUser.email) return;

    if (newPassword !== confirmPassword) {
      setMessage({ type: 'error', text: 'As novas senhas não coincidem.' });
      return;
    }

    try {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updatePassword(auth.currentUser, newPassword);

      setIsChangingPassword(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage({ type: 'success', text: 'Senha alterada com sucesso!' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Erro ao alterar senha.' });
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold text-white">Meu Perfil</h1>
      
      {message.text && (
        <div className={`p-4 rounded-xl border ${message.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500' : 'bg-red-500/10 border-red-500/20 text-red-500'}`}>
          {message.text}
        </div>
      )}

      {isCropping && imageSrc && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="bg-[#111111] border border-zinc-800 rounded-2xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-zinc-800">
              <h3 className="text-lg font-bold text-white">Ajustar Foto</h3>
              <button 
                onClick={() => {
                  setIsCropping(false);
                  setImageSrc(null);
                }}
                className="text-zinc-400 hover:text-white transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            
            <div className="relative h-80 w-full bg-black">
              <Cropper
                image={imageSrc}
                crop={crop}
                zoom={zoom}
                aspect={1}
                cropShape="round"
                showGrid={false}
                onCropChange={setCrop}
                onCropComplete={onCropComplete}
                onZoomChange={setZoom}
              />
            </div>
            
            <div className="p-6 space-y-6">
              <div className="flex items-center gap-4">
                <ZoomOut className="w-5 h-5 text-zinc-400" />
                <input
                  type="range"
                  value={zoom}
                  min={1}
                  max={3}
                  step={0.1}
                  aria-labelledby="Zoom"
                  onChange={(e) => {
                    setZoom(Number(e.target.value));
                  }}
                  className="flex-1 h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />
                <ZoomIn className="w-5 h-5 text-zinc-400" />
              </div>
              
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setIsCropping(false);
                    setImageSrc(null);
                  }}
                  className="flex-1 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-medium transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleCropSave}
                  disabled={uploading}
                  className="flex-1 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-medium transition-colors flex items-center justify-center gap-2"
                >
                  {uploading ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <Save className="w-5 h-5" />
                      Salvar
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden">
        <div className="p-8 flex flex-col items-center border-b border-zinc-800/80 relative">
          <div className="relative group">
            <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-emerald-500 to-emerald-700 flex items-center justify-center text-white text-4xl font-bold shadow-lg border-4 border-zinc-900 mb-4 overflow-hidden">
              {user?.avatar ? (
                <img src={user.avatar} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                user?.name?.charAt(0).toUpperCase()
              )}
            </div>
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="absolute bottom-4 right-0 p-2 bg-zinc-800 rounded-full border-2 border-zinc-900 text-white hover:bg-zinc-700 transition-colors"
            >
              <Camera className="w-4 h-4" />
            </button>
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleAvatarChange} 
              accept="image/*" 
              className="hidden" 
            />
          </div>
          <h2 className="text-xl font-bold text-white">{user?.name}</h2>
          <p className="text-zinc-400">{user?.email}</p>
        </div>
        
        <div className="p-6 space-y-6">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider">Informações Pessoais</h3>
              {!isEditing && (
                <button onClick={() => setIsEditing(true)} className="text-sm text-emerald-500 hover:text-emerald-400 font-medium">
                  Editar
                </button>
              )}
            </div>
            
            {isEditing ? (
              <form onSubmit={handleProfileUpdate} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Nome Completo</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>
                <div className="flex gap-2 justify-end">
                  <button type="button" onClick={() => setIsEditing(false)} className="px-4 py-2 text-zinc-400 hover:text-white transition-colors">
                    Cancelar
                  </button>
                  <button type="submit" className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl transition-colors">
                    <Save className="w-4 h-4" />
                    Salvar
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-4 bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                  <User className="w-5 h-5 text-zinc-400" />
                  <div>
                    <p className="text-sm text-zinc-500">Nome Completo</p>
                    <p className="text-white font-medium">{user?.name}</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                  <Mail className="w-5 h-5 text-zinc-400" />
                  <div>
                    <p className="text-sm text-zinc-500">Email</p>
                    <p className="text-white font-medium">{user?.email}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
          
          <div>
            <h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4">Segurança</h3>
            
            {isChangingPassword ? (
              <form onSubmit={handlePasswordChange} className="space-y-4 bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                <div className="flex justify-between items-center mb-2">
                  <h4 className="text-white font-medium">Alterar Senha</h4>
                  <button type="button" onClick={() => setIsChangingPassword(false)} className="text-zinc-400 hover:text-white">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Senha Atual</label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full bg-[#111111] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Nova Senha</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full bg-[#111111] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Confirmar Nova Senha</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-[#111111] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>
                <div className="flex justify-end pt-2">
                  <button type="submit" className="bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl transition-colors">
                    Atualizar Senha
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <button onClick={() => setIsChangingPassword(true)} className="w-full flex items-center justify-between bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50 hover:bg-zinc-800 transition-colors text-left">
                  <div className="flex items-center gap-4">
                    <Key className="w-5 h-5 text-zinc-400" />
                    <div>
                      <p className="text-white font-medium">Alterar Senha</p>
                      <p className="text-sm text-zinc-500">Atualize sua senha de acesso</p>
                    </div>
                  </div>
                </button>
                <button className="w-full flex items-center justify-between bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50 hover:bg-zinc-800 transition-colors text-left">
                  <div className="flex items-center gap-4">
                    <Shield className="w-5 h-5 text-zinc-400" />
                    <div>
                      <p className="text-white font-medium">Autenticação em 2 Fatores</p>
                      <p className="text-sm text-zinc-500">Adicione mais segurança à sua conta</p>
                    </div>
                  </div>
                  <span className="bg-zinc-800 text-zinc-400 text-xs px-2 py-1 rounded">Desativado</span>
                </button>
              </div>
            )}
          </div>
          
          <div className="pt-4 border-t border-zinc-800/80">
            <button 
              onClick={logout}
              className="w-full flex items-center justify-center gap-2 bg-red-500/10 text-red-500 hover:bg-red-500/20 p-4 rounded-xl transition-colors font-medium"
            >
              <LogOut className="w-5 h-5" />
              Sair da Conta
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
