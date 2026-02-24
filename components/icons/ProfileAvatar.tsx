
import React from 'react';

interface ProfileAvatarProps {
    className?: string;
    classNamePath?: string;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({ 
    className = "w-12 h-12 text-gray-400",
    classNamePath = "fill-current"
}) => (
    <svg 
        className={className} 
        viewBox="0 0 24 24" 
        fill="none" 
        xmlns="http://www.w3.org/2000/svg"
    >
        <circle cx="12" cy="12" r="12" className="fill-slate-200 dark:fill-slate-700" />
        <path 
            d="M12 12C14.21 12 16 10.21 16 8C16 5.79 14.21 4 12 4C9.79 4 8 5.79 8 8C8 10.21 9.79 12 12 12ZM12 14C9.33 14 4 15.34 4 18V20H20V18C20 15.34 14.67 14 12 14Z" 
            className={classNamePath}
        />
    </svg>
);
