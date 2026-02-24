
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

interface SplashScreenProps {
    onComplete?: () => void;
    logo?: string;
    companyName?: string;
}

const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete, logo, companyName }) => {
    
    const [dominantColor, setDominantColor] = useState<string>('255, 255, 255'); // Default white
    const [isColorLoaded, setIsColorLoaded] = useState(false);

    // 1. Extract color from logo to match brand palette
    useEffect(() => {
        if (logo) {
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.src = logo;
            img.onload = () => {
                try {
                    const canvas = document.createElement('canvas');
                    const ctx = canvas.getContext('2d');
                    canvas.width = 1;
                    canvas.height = 1;
                    if (ctx) {
                        ctx.drawImage(img, 0, 0, 1, 1);
                        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
                        setDominantColor(`${r}, ${g}, ${b}`);
                        setIsColorLoaded(true);
                    }
                } catch (e) {
                    console.warn("Could not extract color", e);
                    setIsColorLoaded(true); // Proceed anyway
                }
            };
            img.onerror = () => setIsColorLoaded(true);
        } else {
            setIsColorLoaded(true);
        }
    }, [logo]);

    // 2. Timer for animation sequence (Backup timer slightly longer than parent to avoid flicker)
    useEffect(() => {
        if (onComplete) {
            const timer = setTimeout(() => {
                onComplete();
            }, 2100); 
            return () => clearTimeout(timer);
        }
    }, [onComplete]);

    return (
        <div className="fixed inset-0 z-[9999] bg-black flex flex-col items-center justify-center overflow-hidden">
            {/* 
               FAST NATIVE-LIKE ANIMATION SEQUENCE (2 SECONDS TOTAL):
               0.0s - 1.2s: Background Pulse / Aura
               0.0s - 0.8s: Horizontal Line Cut
               0.2s - 0.8s: Logo Scale & Fade In (Rapid)
               0.6s - 1.0s: Text Reveal
               1.0s - 2.0s: Idle / Hold
            */}

            {/* PHASE 1 & 2: The Horizontal Pulse / Aura */}
            <motion.div
                initial={{ scaleX: 0, scaleY: 0.05, opacity: 0 }}
                animate={{ 
                    scaleX: [0, 1.5, 0.8], 
                    scaleY: [0.05, 0.1, 2], // Expands vertically later to reveal logo
                    opacity: [0, 1, 0] 
                }}
                transition={{ 
                    duration: 1.2, 
                    times: [0, 0.4, 1],
                    ease: "easeInOut" 
                }}
                className="absolute w-64 h-64 rounded-full blur-[60px]"
                style={{ backgroundColor: `rgba(${dominantColor}, 0.6)` }}
            />

            {/* Sharp Horizontal Line Effect */}
            <motion.div
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: ["0%", "80%", "0%"], opacity: [0, 1, 0] }}
                transition={{ duration: 0.8, ease: "circOut" }}
                className="absolute h-1 bg-white z-0 blur-sm"
                style={{ boxShadow: `0 0 20px 5px rgba(${dominantColor}, 0.8)` }}
            />

            <div className="relative z-10 flex flex-col items-center">
                {/* PHASE 3: Logo Reveal */}
                <motion.div
                    initial={{ scale: 0.5, opacity: 0, y: 20 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    transition={{ delay: 0.2, duration: 0.5, type: "spring", stiffness: 200, damping: 15 }}
                    className="mb-8 relative"
                >
                    {/* Subtle Backlight behind logo */}
                    <div 
                        className="absolute inset-0 blur-3xl rounded-full opacity-40 animate-pulse"
                        style={{ backgroundColor: `rgba(${dominantColor}, 0.5)` }}
                    ></div>
                    
                    {logo ? (
                        <img 
                            src={logo} 
                            alt="Logo" 
                            className="w-40 h-40 object-contain relative z-10 drop-shadow-2xl" 
                        />
                    ) : (
                        <div 
                            className="w-32 h-32 flex items-center justify-center border-4 rounded-full relative z-10 bg-black/50 backdrop-blur-sm"
                            style={{ borderColor: `rgb(${dominantColor})` }}
                        >
                            <span className="material-icons text-6xl" style={{ color: `rgb(${dominantColor})` }}>storefront</span>
                        </div>
                    )}
                </motion.div>

                {/* PHASE 4: Text Reveal */}
                <motion.div
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.6, duration: 0.4 }}
                    className="text-center"
                >
                    <h1 className="text-4xl md:text-5xl font-black text-white tracking-[0.2em] uppercase drop-shadow-lg flex items-center justify-center gap-3">
                        {companyName || 'NEXUS'} 
                        <motion.span 
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.8, duration: 0.3 }}
                            className="text-white bg-white/10 px-2 rounded text-sm tracking-widest border border-white/20"
                            style={{ color: `rgb(${dominantColor})`, borderColor: `rgba(${dominantColor}, 0.3)` }}
                        >
                            APP
                        </motion.span>
                    </h1>
                </motion.div>
            </div>
        </div>
    );
};

export default SplashScreen;
