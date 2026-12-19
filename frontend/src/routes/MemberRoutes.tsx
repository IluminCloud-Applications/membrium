import { Routes, Route, Navigate } from "react-router-dom";
import { MemberHomePage, MemberProfilePage, LessonPlayerPage } from "@/pages/member";
import { PreviewProvider } from "@/contexts/PreviewContext";
import { useAuth } from "@/hooks/useAuth";

/**
 * Student member area routes.
 * Mounted at /member/*
 *
 * Only admins can enter preview mode; ?preview=true in the URL alone
 * never grants preview mode to students or unauthenticated users.
 *
 * NOTE: Authentication is handled by ProtectedRoute in App.tsx.
 */
export function MemberRoutes() {
    const { userType } = useAuth();
    const isPreview = userType === "admin";

    return (
        <PreviewProvider isPreview={isPreview}>
            <Routes>
                <Route index element={<MemberHomePage />} />
                <Route path="perfil" element={<MemberProfilePage />} />
                <Route path=":courseId/:moduleId" element={<LessonPlayerPage />} />
                <Route path="*" element={<Navigate to="/member" replace />} />
            </Routes>
        </PreviewProvider>
    );
}
