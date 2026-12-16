import type { MemberModule } from "@/types/member";
import { LazyImage } from "@/components/ui/LazyImage";
import { LazyVideo } from "@/components/ui/LazyVideo";
import { isVideoUrl, getVideoPosterUrl } from "@/utils/mediaUtils";

interface ModuleCardProps {
    module: MemberModule;
    index: number;
    onClick: () => void;
    hideModuleInfo?: boolean;
    hasAccess?: boolean;
    checkoutUrl?: string | null;
}

export function ModuleCard({ module, index, onClick, hideModuleInfo, hasAccess, checkoutUrl }: ModuleCardProps) {
    const progress = module.totalLessons > 0
        ? Math.round((module.completedLessons / module.totalLessons) * 100)
        : 0;

    const isCompleted = progress === 100;
    const isLocked = module.isLocked ?? false;
    const daysRemaining = module.unlockDaysRemaining ?? 0;

    function handleClick() {
        if (hasAccess === false && checkoutUrl) {
            window.open(checkoutUrl, "_blank", "noopener,noreferrer");
            return;
        }
        if (isLocked) return; // Don't navigate if locked
        onClick();
    }

    return (
        <button
            className={`member-module-card ${isLocked ? "member-module-locked" : ""}`}
            onClick={handleClick}
            style={{ animationDelay: `${index * 0.05}s` }}
            title={hasAccess === false && checkoutUrl ? "Clique para adquirir este curso" : (isLocked ? (daysRemaining > 0 ? `Libera em ${daysRemaining} dia${daysRemaining !== 1 ? "s" : ""}` : "Adquira para liberar") : module.name)}
        >
            <div className="member-module-image-wrap">
                {module.image ? (
                    isVideoUrl(module.image) ? (
                        <LazyVideo
                            src={`/static/uploads/${module.image}`}
                            poster={getVideoPosterUrl(`/static/uploads/${module.image}`)}
                            alt={module.name}
                            className="member-module-image"
                            rootMargin="300px"
                            fallbackIcon="ri-folder-video-line"
                        />
                    ) : (
                        <LazyImage
                            src={`/static/uploads/${module.image}`}
                            alt={module.name}
                            className="member-module-image"
                            draggable={false}
                            rootMargin="300px"
                            fallbackIcon="ri-folder-video-line"
                        />
                    )
                ) : (
                    <div className="member-module-placeholder">
                        <i className="ri-folder-video-line" />
                    </div>
                )}

                {/* Lock badge */}
                {isLocked && (
                    <div className="member-module-lock-badge">
                        <i className="ri-lock-line" />
                    </div>
                )}

                {/* Progress overlay (only if unlocked) */}
                {!isLocked && module.totalLessons > 0 && (
                    <div className="member-module-progress-bar">
                        <div
                            className="member-module-progress-fill"
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                )}

                {/* Completed badge */}
                {!isLocked && isCompleted && (
                    <div className="member-module-completed-badge">
                        <i className="ri-check-line" />
                    </div>
                )}

                {/* Play icon overlay — visible on hover, fully themeable */}
                {!isLocked && (
                    <div className="member-module-play-overlay">
                        <i className="ri-play-fill" />
                    </div>
                )}
            </div>

            {!hideModuleInfo && (
                <div className="member-module-info">
                    <h3 className="member-module-name">{module.name}</h3>
                    <p className="member-module-meta">
                        {isLocked ? (
                            <span className="member-module-lock-text">
                                {hasAccess === false && checkoutUrl ? (
                                    <>
                                        <i className="ri-shopping-cart-2-line" />
                                        Adquirir Curso
                                    </>
                                ) : (
                                    <>
                                        <i className="ri-lock-line" />
                                        {daysRemaining > 0
                                            ? `Libera em ${daysRemaining} dia${daysRemaining !== 1 ? "s" : ""}`
                                            : "Adquira para liberar"
                                        }
                                    </>
                                )}
                            </span>
                        ) : (
                            <>
                                {module.completedLessons}/{module.totalLessons} aulas
                                {progress > 0 && !isCompleted && ` · ${progress}%`}
                            </>
                        )}
                    </p>
                </div>
            )}
        </button>
    );
}
