'use client';

import { useCallback, useContext, useEffect, useState } from 'react';
import { UserContext } from '../context/User_Context';
import { useTabPageActive } from '../components/TabPageActivity';
import { useOfflineAvatar } from '../hooks/useOfflineAvatar';
import PageSkeleton from '../components/PageSkeleton';
import ProfileLayout from '../components/profile/ProfileLayout';
import ProfileHeaderCard from '../components/profile/ProfileHeaderCard';
import ProfileStats from '../components/profile/ProfileStats';
import FriendshipControls from '../components/profile/FriendshipControls';
import TestimonyBoard from '../components/testimonies/TestimonyBoard';
import { useProfileNotesStore } from '../components/testimonies/TestimonyFeedProvider';
import { ProfileAvatar, ProfilePhotoViewer } from './ProfilePortrait';
import ProfileError from './ProfileError';

export default function VisitorProfile({ profileUserId }) {
    const { isLogin, user_id } = useContext(UserContext);
    const pageActive = useTabPageActive();
    const store = useProfileNotesStore();
    const [profile, setProfile] = useState(() => store.getSnapshot(profileUserId));
    const [viewingPhoto, setViewingPhoto] = useState(false);
    const user = profile.user;
    const { src, markFailed } = useOfflineAvatar(profileUserId, user?.profilePhoto);

    useEffect(() => {
        if (!pageActive) return;
        const apply = () => setProfile(store.getSnapshot(profileUserId));
        const unsubscribe = store.subscribe(profileUserId, apply);
        apply();
        void store.ensure(profileUserId);
        return unsubscribe;
    }, [pageActive, profileUserId, store]);

    const refreshFriendship = useCallback(() => window.dispatchEvent(new Event('taspe7:friends-push')), []);
    const revokeFriendship = () => {
        const previous = profile;
        setProfile({
            ...profile, items: [], nextCursor: null, canViewTestimonies: false, relationship: 'none',
            stats: { ...profile.stats, friends: Math.max(0, (profile.stats?.friends || 0) - 1), testimonies: null },
        });
        return () => setProfile(previous);
    };

    if (!user) return profile.error || profile.ready
        ? <ProfileError error={profile.error || 'Profile unavailable. Please try again.'} />
        : <PageSkeleton variant="profile" fullPage />;

    return <ProfileLayout>
        <ProfileHeaderCard user={user} avatar={<ProfileAvatar src={src} name={user.Name} onError={markFailed}
            onClick={src ? () => setViewingPhoto(true) : undefined} />}
            stats={profile.stats && <ProfileStats stats={profile.stats}
                profileUserId={profileUserId} token={isLogin} userId={user_id} />}>
            <FriendshipControls profile={profile} token={isLogin} userId={user_id} refreshing={profile.checking}
                onRevoke={revokeFriendship} onRefresh={refreshFriendship} />
        </ProfileHeaderCard>
        <TestimonyBoard profileUserId={profileUserId} profileAccess={profile.canViewTestimonies} manageProfile={false} />
        {viewingPhoto && src && <ProfilePhotoViewer src={src} onError={markFailed} onClose={() => setViewingPhoto(false)} />}
    </ProfileLayout>;
}
