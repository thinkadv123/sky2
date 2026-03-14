import React, { useEffect, useState } from 'react';
import { User, KINDNESS_TIPS } from '../types';
import { ShieldAlert, CheckCircle, Lock } from 'lucide-react';

interface CooldownOverlayProps {
  user: User;
  onCheckStatus: () => void;
}

const CooldownOverlay: React.FC<CooldownOverlayProps> = ({ user, onCheckStatus }) => {
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [tip, setTip] = useState<string>("");
  const [emailStatus, setEmailStatus] = useState<'sending' | 'sent'>('sending');

  useEffect(() => {
    setTip(KINDNESS_TIPS[Math.floor(Math.random() * KINDNESS_TIPS.length)]);
  }, []);

  useEffect(() => {
    if (user.status === 'banned_permanent') {
      const timer = setTimeout(() => {
        setEmailStatus('sent');
      }, 3000);
      return () => clearTimeout(timer);
    }

    const interval = setInterval(() => {
      if (user.cooldownEndTime) {
        const remaining = Math.max(0, Math.ceil((user.cooldownEndTime - Date.now()) / 1000));
        setTimeLeft(remaining);

        if (remaining <= 0) {
          onCheckStatus();
        }
      }
    }, 500);

    return () => clearInterval(interval);
  }, [user, onCheckStatus]);

  const isBanned = user.status === 'banned_permanent';

  return (
    <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-[9999] flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-300">
      
      <div className="bg-[#202c33] text-[#e9edef] rounded-2xl max-w-md w-full shadow-2xl shadow-red-900/40 border border-[#2a3942] transform scale-100 overflow-hidden">
        
        {/* FLASHING ALERT HEADER */}
        <div className="bg-red-600 py-4 shadow-md animate-pulse">
           <h2 className="text-white font-black tracking-widest flex items-center justify-center gap-3 text-xl">
              <ShieldAlert className="w-8 h-8 text-white fill-red-800" /> 
              {isBanned ? "ACCOUNT SUSPENDED" : "BULLYING DETECTED"}
           </h2>
        </div>

        <div className="p-8">
            {/* Reason Box */}
            {user.banReason && (
                <div className="bg-red-500/10 border border-red-500/30 p-4 rounded-xl mb-6 text-left">
                    <p className="text-red-400 text-[10px] font-bold uppercase tracking-widest mb-1">Moderator Note:</p>
                    <p className="text-white font-medium">"{user.banReason}"</p>
                </div>
            )}
            
            {isBanned ? (
            <div className="space-y-6">
                <p className="text-[#8696a0] text-lg">
                    You have been blocked from <b>MLS 5K CLASS</b> for repeated bullying.
                </p>
                
                <div className="bg-[#111b21] rounded-xl p-6 border border-[#2a3942]">
                {emailStatus === 'sending' ? (
                    <div className="flex flex-col items-center py-2">
                    <div className="w-8 h-8 border-4 border-[#00a884] border-t-transparent rounded-full animate-spin mb-4"></div>
                    <span className="text-[#00a884] font-mono tracking-widest">CONNECTING TO PARENT EMAIL...</span>
                    </div>
                ) : (
                    <div className="flex flex-col items-center py-2 animate-in zoom-in">
                    <CheckCircle className="w-10 h-10 text-[#00a884] mb-3" />
                    <span className="text-lg font-bold text-white">REPORT SENT</span>
                    <span className="text-sm text-[#8696a0] mt-1">Copy sent to School Admin</span>
                    </div>
                )}
                </div>
            </div>
            ) : (
            <div>
                <div className="bg-[#111b21] p-5 mb-8 rounded-lg text-left border-l-4 border-[#00a884]">
                    <p className="text-[#e9edef] italic text-lg font-light">"{tip}"</p>
                </div>

                <div className="flex flex-col items-center justify-center bg-black/30 rounded-lg py-4 border border-[#2a3942]">
                    <div className="text-7xl font-mono text-[#00a884] font-bold tracking-widest">
                    {timeLeft}
                    </div>
                    <p className="text-xs text-[#8696a0] uppercase tracking-[0.2em] mt-2">Seconds Timeout</p>
                </div>
            </div>
            )}
        </div>
      </div>
    </div>
  );
};

export default CooldownOverlay;