import { Activity } from 'lucide-react';

export default function ProfileError({ error }) {
    return (
            <div data-preview-content="profile" className="app-page min-h-screen flex items-center justify-center p-4 transition-colors duration-150">
                <div className="bg-red-500/10 border border-red-500/20 rounded-3xl p-8 max-w-md w-full text-center backdrop-blur-xl">
                    <Activity className="w-12 h-12 text-red-400 mx-auto mb-4 opacity-80" />
                    <h2 className="text-xl font-bold text-red-200 mb-2">Oops! Something went wrong.</h2>
                    <p className="text-red-300/80 text-sm mb-6">{error}</p>
                    <button onClick={() => window.location.reload()} className="px-6 py-2.5 bg-red-500/20 hover:bg-red-500/30 text-red-200 text-sm font-bold rounded-xl transition-colors border border-red-500/30">
                        Try Again
                    </button>
                </div>
            </div>
    );
}
