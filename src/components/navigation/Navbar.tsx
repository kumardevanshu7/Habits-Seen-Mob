import React, { useEffect, useState } from 'react';
import { useAppStore } from '../../stores/useAppStore';
import { Button } from '../ui/Button';
import { Plus, BookOpen, BarChart2, Heart, Zap, ArrowDownCircle, User as UserIcon, Play } from 'lucide-react';
import { PointsSystemModal } from './PointsSystemModal';
import { ProfileModal } from '../profile/ProfileModal';
import { MOTIVATIONAL_REELS } from '../../utils/motivationalReels';
import { useUpdateStore } from '../../stores/useUpdateStore';

interface NavbarProps {
  activeTab: 'habits' | 'challenges' | 'tracking' | 'breaks' | 'analytics';
  onSelectTab: (tab: 'habits' | 'challenges' | 'tracking' | 'breaks' | 'analytics') => void;
  onOpenCreateHabit: () => void;
  onOpenProfile?: () => void;
  onOpenReels?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  onSelectTab,
  onOpenCreateHabit,
  onOpenProfile,
  onOpenReels,
}) => {
  const user = useAppStore((s) => s.user);
  const currentUser = useAppStore((s) => s.currentUser);
  const profileLoading = useAppStore((s) => s.profileLoading);
  const updateInfo = useUpdateStore((s) => s.updateInfo);
  const verifiedApkInfo = useUpdateStore((s) => s.verifiedApkInfo);
  const isCheckingUpdates = useUpdateStore((s) => s.updateStatus === 'checking');
  const checkUpdates = useUpdateStore((s) => s.checkUpdates);
  const openUpdateDialog = useUpdateStore((s) => s.openUpdateDialog);
  const [isPointsInfoOpen, setIsPointsInfoOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const reelsCount = MOTIVATIONAL_REELS.length;

  const handleOpenProfile = () => {
    if (onOpenProfile) {
      onOpenProfile();
    } else {
      setIsProfileModalOpen(true);
    }
  };

  const hearts = user?.gamification?.hearts ?? 5;
  const maxHearts = user?.gamification?.maxHearts ?? 5;
  const totalXp = user?.gamification?.totalXp ?? 0;
  const userName = user?.name || user?.onboarding?.name || currentUser?.displayName || 'User';
  const avatarUrl = user?.avatarUrl || currentUser?.photoURL;
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [avatarUrl]);

  const userInitials = userName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <>
      <header className="sticky top-0 z-40 bg-canvas/90 backdrop-blur-md safe-top pt-3 sm:pt-1">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-2.5 sm:gap-4">
          {/* LEFT: USER PROFILE AVATAR + NAME */}
          <button
            type="button"
            onClick={handleOpenProfile}
            className="flex items-center gap-2.5 sm:gap-3 hover:opacity-90 transition-opacity cursor-pointer text-left min-w-0 flex-1"
          >
            {avatarUrl && !avatarLoadError ? (
              <img
                src={avatarUrl}
                alt={userName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarLoadError(true)}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full object-cover border-2 border-white shadow-sm shrink-0"
              />
            ) : (
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gradient-to-tr from-amber-200 to-rose-200 text-ink flex items-center justify-center font-display font-bold text-sm border-2 border-white shadow-sm shrink-0">
                {userInitials || <UserIcon size={19} className="text-zinc-700" />}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="font-display font-bold text-sm sm:text-lg text-ink tracking-tight truncate">
                {userName}
              </h2>
              <div className="flex items-center gap-1.5 sm:gap-2 text-xs text-charcoal whitespace-nowrap">
                {profileLoading && !user ? (
                  <span className="h-3.5 w-24 rounded-full bg-zinc-200 animate-pulse inline-block" />
                ) : (
                  <>
                    <span className="flex items-center gap-1 font-semibold text-rose-500">
                      <Heart size={12} className="fill-rose-500" /> {hearts}/{maxHearts}
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1 font-semibold text-amber-600">
                      <Zap size={12} className="fill-amber-500" /> {totalXp} XP
                    </span>
                  </>
                )}
              </div>
            </div>
          </button>

          {/* RIGHT: ACTION BUTTONS */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {/* Motivational Reels Button */}
            {onOpenReels && reelsCount > 0 && (
              <button
                type="button"
                onClick={onOpenReels}
                className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-tr from-rose-500 via-primary to-amber-500 p-[1.5px] shadow-2xs hover:scale-105 active:scale-95 transition-all cursor-pointer group"
                title={`Watch Motivational Reels (${reelsCount} Videos)`}
                aria-label={`Watch Motivational Reels (${reelsCount} Videos)`}
              >
                <div className="w-full h-full rounded-full bg-white flex items-center justify-center text-primary group-hover:bg-rose-50 transition-colors">
                  <Play size={14} className="fill-primary translate-x-0.5" />
                </div>
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white font-mono text-[9px] font-black shadow-xs animate-pulse">
                  {reelsCount}
                </span>
              </button>
            )}

            {/* Live App Updater Trigger */}
            <button
              type="button"
              disabled={isCheckingUpdates}
              onClick={() => {
                if (verifiedApkInfo || updateInfo?.hasUpdate) {
                  openUpdateDialog();
                } else {
                  void checkUpdates(true);
                }
              }}
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white flex items-center justify-center text-zinc-700 hover:bg-zinc-100 shadow-2xs border border-hairline transition-all active:scale-95 disabled:opacity-60"
              title="Check App Updates"
              aria-label="Check App Updates"
            >
              <ArrowDownCircle
                size={18}
                className={
                  isCheckingUpdates
                    ? 'animate-pulse text-primary'
                    : updateInfo?.hasUpdate || verifiedApkInfo
                    ? 'text-emerald-600'
                    : undefined
                }
              />
              {(updateInfo?.hasUpdate || verifiedApkInfo) && (
                <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white animate-pulse" />
              )}
            </button>

            {/* Points & Rules Guide */}
            <button
              type="button"
              onClick={() => setIsPointsInfoOpen(true)}
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white flex items-center justify-center text-zinc-700 hover:bg-zinc-100 shadow-2xs border border-hairline transition-all active:scale-95"
              title="Points & Rules Guide"
              aria-label="Points & Rules Guide"
            >
              <BookOpen size={17} />
            </button>

            {/* Analytics */}
            <button
              type="button"
              onClick={() => onSelectTab('analytics')}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white flex items-center justify-center text-zinc-700 hover:bg-zinc-100 shadow-2xs border border-hairline transition-all active:scale-95"
              title="Analytics Overview"
              aria-label="Analytics Overview"
            >
              <BarChart2 size={17} />
            </button>

            {/* Desktop Add Button */}
            <Button
              onClick={onOpenCreateHabit}
              variant="primary"
              size="md"
              className="hidden sm:flex gap-1.5 text-xs sm:text-sm bg-black text-white hover:bg-zinc-800 rounded-full px-5 py-2.5"
            >
              <Plus size={16} /> <span>New Habit</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Points & Rules Info Modal */}
      <PointsSystemModal
        isOpen={isPointsInfoOpen}
        onClose={() => setIsPointsInfoOpen(false)}
      />

      {/* Fallback Profile Modal */}
      {!onOpenProfile && (
        <ProfileModal
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
        />
      )}
    </>
  );
};
