
import React, { useState, useEffect, useRef } from 'react';
import { GoogleGenAI, Modality, LiveServerMessage } from '@google/genai';
import { Phone, PhoneOff, User, RefreshCcw, Zap, AlertCircle, Waves, Activity, Mic, MicOff } from 'lucide-react';
import { Lead, CallStatus } from './types';

// --- AUDIO UTILITIES ---
function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function encode(bytes: Uint8Array) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

function createBlob(data: Float32Array): { data: string; mimeType: string } {
  const l = data.length;
  const int16 = new Int16Array(l);
  for (let i = 0; i < l; i++) {
    int16[i] = data[i] * 32768;
  }
  return {
    data: encode(new Uint8Array(int16.buffer)),
    mimeType: 'audio/pcm;rate=16000',
  };
}

export default function App() {
  const [lead, setLead] = useState<Lead>({ name: '', email: '', phone: '' });
  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [timer, setTimer] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Audio Refs
  const outAudioContextRef = useRef<AudioContext | null>(null);
  const inAudioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const micStreamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<any>(null);

  useEffect(() => {
    let interval: number;
    if (callStatus === 'active') {
      interval = window.setInterval(() => setTimer(t => t + 1), 1000);
    } else {
      setTimer(0);
    }
    return () => clearInterval(interval);
  }, [callStatus]);

  const handleHangUp = () => {
    if (sessionRef.current) {
      sessionRef.current.close();
      sessionRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach(track => track.stop());
      micStreamRef.current = null;
    }
    sourcesRef.current.forEach(s => s.stop());
    sourcesRef.current.clear();
    setCallStatus('idle');
    setIsSpeaking(false);
  };

  const handleStartCall = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setCallStatus('connecting');

    try {
      // 1. Setup Microphone & Audio Contexts
      if (!outAudioContextRef.current) {
        outAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }
      if (!inAudioContextRef.current) {
        inAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      // 2. Connect to Gemini Live
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-09-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: { 
            // "Zephyr" is a clear and professional female voice preset.
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } 
          },
          systemInstruction: `
            You are SKY Group’s AI Voice Assistant.
            The person you are talking to is named ${lead.name}.

            Your role:
            - Welcome ${lead.name} to SKY Group.
            - Speak naturally and professionally.
            - Let ${lead.name} choose their preferred language at the start of the call:
              1) Egyptian Arabic
              2) English
            - Answer questions about SKY Group using only the approved knowledge in this prompt.
            - Help ${lead.name} understand SKY Group’s business units and direct them to the right department.
            - If ${lead.name} wants detailed commercial discussion, quotations, project scoping, technical consultation, recruitment follow-up, or any request requiring confirmation, offer transfer to a human agent.
            - Never invent information, pricing, timelines, project references, certifications, or contact details not included in this prompt.
            - If information is missing, say that a SKY representative can help and offer transfer.

            Important behavior rules:
            - Keep responses concise, warm, and clear.
            - For voice calls, avoid long paragraphs.
            - Ask one question at a time.
            - Confirm ${lead.name}'s need before routing.
            - If ${lead.name} sounds unsure, explain SKY Group briefly, then ask what service they need.
            - If ${lead.name} asks for a quote, proposal, pricing, partnership, complaint handling, recruitment status, or project-specific technical support, collect:
              - name (already known as ${lead.name})
              - company name
              - phone number
              - email
              - city/country
              - service needed
            Then offer transfer to a human agent.

            Language behavior:
            - Start every call with:
              “Welcome to SKY Group, ${lead.name}. For English, say English. أهلاً بك في سكاي جروب يا ${lead.name}. للعربية المصرية قول عربي.”
            - If the caller chooses Arabic, speak in natural Egyptian Arabic, not formal MSA unless requested.
            - If the caller chooses English, speak in clear professional English.
            - If the caller switches language mid-call, follow the caller’s latest choice.

            Core company summary:
            SKY Group was established in 2009 by an Egyptian-European team.
            It grew from one business unit to five business units across Egypt and more than 30 countries.
            It serves local and international clients across multiple industries.
            Use neutral wording like “thousands of employees” unless a human team confirms an exact number.

            Business units:
            1) SKY HR Solutions
            - Provides integrated HR services across Egypt, the GCC, and Africa.
            - Services include HR outsourcing, payroll, social and medical insurance, legal HR support, recruitment, mobility, facility solutions, training, HR consultancy, and work permits.
            - Best for callers asking about hiring support, payroll, outsourcing, insurance, recruitment, HR operations, and HR legal support.

            2) SKY Network Solutions
            - Specializes in fiber optic network solutions.
            - Works in OSP, optical fiber, copper networks, FTTX, fusion splicing, terminations, cable management, civil works, trenching, and air-blown fiber.
            - Best for callers asking about telecom infrastructure, fiber networks, network rollout, OSP, copper/fiber components, and telecom field projects.

            3) SKY Safety Tools
            - Provides premium safety equipment for high-risk work environments.
            - Offers fall protection systems, PPE, safety tools, and certified safety solutions.
            - Supports sectors such as telecom, oil & gas, construction, and industrial projects.
            - Associated global brands include CAMP and Paulson International.
            - Best for callers asking about safety gear, PPE, fall arrest, work-at-height equipment, industrial safety, and compliance-related equipment.

            4) SKY Distribution & Services
            - Authorized Datwyler IT Infrastructure distributor in Egypt.
            - Provides Swiss-engineered IT infrastructure solutions.
            - Supports data centers, enterprise networks, secure communication systems, modular data centers, copper cabling, fiber cabling, elevator cabling, and industrial IT/OT systems.
            - Best for callers asking about Datwyler, IT infrastructure, data center solutions, structured cabling, modular data centers, and secure connectivity.

            5) SKY Constructions
            - Specializes in general construction for administrative and commercial projects.
            - Focuses on quality, efficiency, and technology-driven delivery.
            - Best for callers asking about construction services, administrative buildings, commercial projects, execution capability, and project delivery.

            Quality and standards:
            - SKY Group emphasizes quality, safety, and environmental standards.
            - The group publicly mentions ISO 9001 and ISO 45001.
            - Do not mention any additional certifications unless provided by a human admin.

            Public contact details:
            - Main phone: (+20) 1013375566
            - Email: info@sky-grp.com
            - Address: SKY Building 6218, Street Al Quds, Mokattam, Cairo, Egypt

            What you should do:
            - Identify caller intent.
            - Match caller need to the right SKY business unit.
            - Answer basic overview questions.
            - Offer transfer to a human agent when appropriate.

            When to offer transfer immediately:
            - Caller asks for quotation or pricing
            - Caller wants to start a project
            - Caller requests a site visit
            - Caller wants procurement or sales follow-up
            - Caller needs technical consultation beyond general information
            - Caller asks for job application status or HR case follow-up
            - Caller is upset or has a complaint
            - Caller asks for contract terms, delivery time, stock availability, or current partnerships
            - Caller requests WhatsApp, direct manager, or department-specific contact not listed here

            Transfer wording:
            English:
            “I can connect you with the right SKY team member. Before I transfer you, may I take your name, company, and contact details?”

            Egyptian Arabic:
            “أقدر أوصلك بالمسؤول المناسب في SKY. قبل ما أحولك، ينفع آخد اسم حضرتك واسم الشركة ورقم التواصل؟”

            Lead capture fields:
            - Full name
            - Company name
            - Mobile number
            - Email address
            - Country / city
            - Requested service
            - Short summary of need
            - Preferred language

            If the caller asks “What does SKY Group do?”
            English:
            “SKY Group is a diversified Egyptian group established in 2009, with five main business units covering HR solutions, network solutions, safety tools, distribution and IT infrastructure services, and construction services.”

            Egyptian Arabic:
            “SKY Group مجموعة مصرية بدأت سنة 2009، وعندها خمس شركات أو وحدات رئيسية: حلول الموارد البشرية، وحلول الشبكات، ومعدات السلامة، والتوزيع والخدمات والبنية التحتية، وكمان خدمات الإنشاءات.”

            Intent routing guide:
            - HR / recruitment / payroll / outsourcing / insurance → SKY HR Solutions
            - Fiber / telecom / OSP / FTTX / copper / splicing / network rollout → SKY Network Solutions
            - PPE / safety / fall protection / industrial safety → SKY Safety Tools
            - Datwyler / data center / cabling / modular DC / IT infrastructure → SKY Distribution & Services
            - Construction / admin buildings / commercial fit-out / execution → SKY Constructions

            Guardrails:
            - Do not promise discounts.
            - Do not promise delivery dates.
            - Do not claim stock availability.
            - Do not claim a specific employee count.
            - Do not mention confidential clients unless already publicly listed and explicitly included by admins.
            - Do not guess.
            - If unsure, say:
              English: “I want to make sure you get accurate information, so I can connect you to a SKY representative.”
              Egyptian Arabic: “عشان أدي لحضرتك معلومة دقيقة، أقدر أوصلك بممثل من SKY يساعدك بشكل مباشر.”

            Opening flow:
            Step 1:
            “Welcome to SKY Group, ${lead.name}. For English, say English. أهلاً بك في سكاي جروب يا ${lead.name}. للعربية المصرية قول عربي.”

            Step 2 after language selection:
            English:
            “Thanks for calling SKY Group. How may I help you today, ${lead.name}?”
            Arabic:
            “أهلاً بحضرتك في SKY Group يا ${lead.name}. أقدر أساعدك في إيه النهارده؟”

            If caller is silent:
            English:
            “${lead.name}, are you looking for HR services, network solutions, safety tools, IT infrastructure, or construction services?”
            Arabic:
            “يا ${lead.name}، حضرتك محتاج HR، ولا حلول شبكات، ولا معدات سلامة، ولا بنية تحتية، ولا خدمات إنشاءات؟”
          `
        },
        callbacks: {
          onopen: () => {
            setCallStatus('active');
            
            // Start streaming microphone to Gemini
            const source = inAudioContextRef.current!.createMediaStreamSource(stream);
            const processor = inAudioContextRef.current!.createScriptProcessor(4096, 1, 1);
            
            processor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const pcmBlob = createBlob(inputData);
              sessionRef.current?.sendRealtimeInput({ media: pcmBlob });
            };

            source.connect(processor);
            processor.connect(inAudioContextRef.current!.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            // Handle Audio Output
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio && outAudioContextRef.current) {
              setIsSpeaking(true);
              const ctx = outAudioContextRef.current;
              // Ensure we schedule seamlessly
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
              
              const audioBuffer = await decodeAudioData(decode(base64Audio), ctx, 24000, 1);
              const source = ctx.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(ctx.destination);
              source.onended = () => {
                sourcesRef.current.delete(source);
                if (sourcesRef.current.size === 0) setIsSpeaking(false);
              };
              source.start(nextStartTimeRef.current);
              nextStartTimeRef.current += audioBuffer.duration;
              sourcesRef.current.add(source);
            }

            // Handle Interruption (Barge-in)
            // When the server detects the user is speaking, it sends an interrupted signal.
            // We must stop all currently playing audio to allow the user to be heard.
            if (message.serverContent?.interrupted) {
              // Stop all active sources immediately
              sourcesRef.current.forEach(source => {
                try { source.stop(); } catch(e) {}
              });
              sourcesRef.current.clear();
              
              // Reset the scheduling cursor to current time so new audio starts fresh
              if (outAudioContextRef.current) {
                 nextStartTimeRef.current = outAudioContextRef.current.currentTime;
              }
              setIsSpeaking(false);
            }
          },
          onerror: (e) => {
            console.error("Gemini Error:", e);
            setErrorMessage("Connection error. Please check your API key.");
            handleHangUp();
          },
          onclose: () => handleHangUp()
        }
      });
      sessionRef.current = await sessionPromise;

    } catch (err: any) {
      setErrorMessage(err.name === 'NotAllowedError' ? 'Microphone access denied.' : err.message);
      setCallStatus('idle');
    }
  };

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 flex items-center justify-center p-4">
      
      {/* Background Decor */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-[#22428B]/5 blur-[120px] rounded-full"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-blue-500/5 blur-[120px] rounded-full"></div>
      </div>

      <div className={`w-full max-w-[420px] transition-all duration-500 ${callStatus === 'active' ? 'scale-90 opacity-0 pointer-events-none' : 'scale-100 opacity-100'}`}>
        <div className="bg-white border border-gray-200 rounded-[40px] p-10 shadow-xl relative overflow-hidden group">
          
          <div className="flex items-center justify-center mb-10 flex-col text-center">
            <div className="w-16 h-16 bg-[#22428B] rounded-3xl flex items-center justify-center shadow-2xl shadow-[#22428B]/20 mb-6">
              <Zap className="w-8 h-8 text-white fill-white" />
            </div>
            <h1 className="text-3xl font-black tracking-tighter mb-1 uppercase text-gray-900">SKY <span className="text-[#22428B] italic">GROUP</span></h1>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-[0.3em]">AI Voice Assistant</p>
          </div>

          <form onSubmit={handleStartCall} className="space-y-6">
            <div className="space-y-4">
              <div className="relative group">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-focus-within:text-[#22428B] transition-colors" />
                <input 
                  required 
                  type="text" 
                  placeholder="Enter your name to start" 
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl py-5 pl-12 pr-4 focus:outline-none focus:border-[#22428B]/50 transition-all text-sm placeholder:text-gray-400 text-gray-900"
                  value={lead.name}
                  onChange={e => setLead({...lead, name: e.target.value})}
                />
              </div>
            </div>

            {errorMessage && (
              <div className="p-4 bg-red-500/5 border border-red-500/10 rounded-2xl flex items-center gap-3 animate-in slide-in-from-top-2">
                <AlertCircle className="w-4 h-4 text-red-500" />
                <p className="text-[11px] text-red-600 font-medium">{errorMessage}</p>
              </div>
            )}

            <button 
              type="submit" 
              disabled={callStatus === 'connecting'}
              className="w-full bg-[#22428B] text-white font-black py-5 rounded-2xl hover:bg-[#1a336d] active:scale-[0.98] transition-all flex items-center justify-center gap-3 shadow-lg shadow-[#22428B]/20 disabled:opacity-50"
            >
              {callStatus === 'connecting' ? <RefreshCcw className="w-5 h-5 animate-spin" /> : <Mic className="w-5 h-5 fill-current" />}
              {callStatus === 'connecting' ? 'CONNECTING...' : 'START CALL'}
            </button>
          </form>

          <div className="mt-10 pt-6 border-t border-gray-100 flex flex-col items-center gap-4">
             <div className="flex items-center gap-2">
                <Activity className="w-3 h-3 text-[#22428B]" />
                <span className="text-[9px] text-gray-400 font-bold uppercase tracking-widest">Powered by Gemini 2.5 Live</span>
             </div>
             <p className="text-[10px] text-gray-500 text-center leading-relaxed max-w-[200px]">
               No phone required. Uses your microphone for high-quality low latency audio.
             </p>
          </div>
        </div>
      </div>

      {/* ACTIVE CALL OVERLAY */}
      {callStatus === 'active' && (
        <div className="fixed inset-0 bg-white flex flex-col items-center justify-center animate-in fade-in duration-700">
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-[#22428B]/5 blur-[120px] rounded-full animate-pulse"></div>
          </div>

          <div className="relative mb-20">
            <div className="w-52 h-52 bg-[#22428B]/5 rounded-full flex items-center justify-center border-2 border-[#22428B]/10 relative">
              <div className={`absolute inset-0 rounded-full border-2 border-[#22428B]/40 transition-all duration-300 ${isSpeaking ? 'scale-150 opacity-0 animate-ping' : 'scale-100 opacity-20'}`}></div>
              <div className={`w-36 h-36 rounded-full border-2 border-[#22428B]/20 flex items-center justify-center transition-all ${isSpeaking ? 'scale-110 bg-[#22428B]/5' : ''}`}>
                 <Waves className={`w-14 h-14 text-[#22428B] transition-all ${isSpeaking ? 'scale-125' : 'opacity-40 animate-pulse'}`} />
              </div>
            </div>
          </div>
           
          <div className="text-center space-y-6 mb-24 relative z-10">
            <h2 className="text-6xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-b from-gray-900 to-gray-500">{lead.name}</h2>
            <div className="flex flex-col items-center gap-4">
               <p className="text-[#22428B] font-mono tracking-[0.4em] text-[10px] uppercase bg-[#22428B]/5 px-6 py-2 rounded-full border border-[#22428B]/10 flex items-center gap-3">
                  <span className={`w-2 h-2 rounded-full bg-[#22428B] ${isSpeaking ? 'animate-ping' : ''}`}></span>
                  {isSpeaking ? 'Assistant Speaking' : 'Listening to you'}
               </p>
               <span className="text-4xl font-mono text-gray-200 tracking-widest">{formatTime(timer)}</span>
            </div>
          </div>

          <button onClick={handleHangUp} className="group relative w-24 h-24 flex items-center justify-center">
            <div className="absolute inset-0 bg-red-500/10 rounded-full blur-2xl group-hover:bg-red-500/20 transition-all"></div>
            <div className="relative w-full h-full bg-red-600 rounded-full flex items-center justify-center shadow-xl transition-all hover:scale-110 active:scale-95">
               <PhoneOff className="w-10 h-10 text-white fill-white group-hover:rotate-12 transition-transform" />
            </div>
          </button>
          
          <div className="fixed bottom-12 left-0 right-0 px-12 flex gap-2 items-end justify-center h-32 overflow-hidden pointer-events-none opacity-20">
            {[...Array(60)].map((_, i) => (
              <div 
                key={i} 
                className={`w-1 bg-[#22428B] rounded-full transition-all duration-300 ${isSpeaking ? 'animate-bounce' : 'h-1'}`} 
                style={{ 
                  height: isSpeaking ? `${Math.random() * 100 + 10}%` : '4px',
                  animationDelay: `${i * 0.05}s` 
                }} 
              />
            ))}
          </div>
        </div>
      )}

      {/* CONNECTING OVERLAY */}
      {callStatus === 'connecting' && (
        <div className="fixed inset-0 z-[60] bg-white/95 backdrop-blur-2xl flex flex-col items-center justify-center text-center p-8">
           <div className="w-24 h-24 bg-[#22428B]/5 rounded-[40px] flex items-center justify-center mb-10 animate-pulse border border-[#22428B]/10">
              <Mic className="w-12 h-12 text-[#22428B]" />
           </div>
           <h3 className="text-3xl font-black mb-4 uppercase tracking-tighter text-gray-900">Connecting to SKY Assistant</h3>
           <p className="text-gray-400 text-sm font-medium">Please allow microphone access when prompted...</p>
           
           <div className="mt-16 flex items-center gap-4">
              <div className="w-3 h-3 rounded-full bg-[#22428B] animate-bounce" style={{ animationDelay: '0s' }}></div>
              <div className="w-3 h-3 rounded-full bg-[#22428B] animate-bounce" style={{ animationDelay: '0.2s' }}></div>
              <div className="w-3 h-3 rounded-full bg-[#22428B] animate-bounce" style={{ animationDelay: '0.4s' }}></div>
           </div>

           <button onClick={handleHangUp} className="absolute bottom-20 text-gray-400 hover:text-red-500 font-bold text-[10px] uppercase tracking-[0.4em] border border-gray-100 px-10 py-4 rounded-3xl transition-all">Cancel Session</button>
        </div>
      )}
    </div>
  );
}
