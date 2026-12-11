import { useCallback, useState, useMemo, useEffect } from "react";
import { ReviewWorkspace } from "../admin/ReviewWorkspace";
import { Button } from "../common/Button";
import { getCurrentUser, type AuthUser } from "../../services/authService";
import { Sidebar, primaryNav } from "./Sidebar";
import { TopBar } from "./TopBar";
import { BottomNav } from "./BottomNav";
import { CommandPalette } from "../common/CommandPalette";
import { Toast } from "../common/Toast";
import { QuickLogModal } from "../common/QuickLogModal";
import { AccountModal } from "../common/AccountModal";
import { BarcodeScannerModal } from "../common/BarcodeScannerModal";
import { DashboardView } from "../dashboard/DashboardView";
import { AnalyzeView } from "../analyze/AnalyzeView";
import { AccountDiary } from "../diary/AccountDiary";
import { InsightsView } from "../insights/InsightsView";
import { AssistantView } from "../assistant/AssistantView";
import { RecipesView } from "../recipes/RecipesView";
import { ProfileView } from "../profile/ProfileView";
import { useNutritionSettings } from "../profile/useNutritionSettings";
import { initialMeals } from "../../data";
import { DEFAULT_GOALS } from "../../services/nutritionEngine";
import type { ChatMessage, UserProfile, View } from "../../types";
import type { SavedMeal } from "../../services/mealService";
import { getDailyHabits } from "../../services/habitService";
import { localDay } from "../../services/nutritionService";

const initialChatMessages: ChatMessage[] = [
  {
    id: "welcome-1",
    role: "assistant",
    content: "Hi Thanh! I’m your NutriAI nutrition copilot. I have context on your breakfast (Eggs & Sourdough), lunch (Phở Bò), and afternoon Greek yogurt. What would you like to explore or optimize for dinner?",
    meta: "Grounded in today’s diary (3 meals logged)",
  },
];

export function AppShell() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  useEffect(() => {
    let mounted = true;
    void getCurrentUser().then((result) => {
      if (mounted) setAuthUser(result.user);
    }).catch(() => {}).finally(() => {
      if (mounted) setCheckingSession(false);
    });
    return () => { mounted = false; };
  }, []);
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [mealRevision, setMealRevision] = useState(0);
  const [selectedMealId, setSelectedMealId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isQuickLogOpen, setIsQuickLogOpen] = useState(false);
  const [isBarcodeOpen, setIsBarcodeOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(initialChatMessages);

  const activeTitle = useMemo(() => {
    if (activeView === "food-reviews") return "Food data reviews";
    if (activeView === "profile") return "Profile & Settings";
    const found = primaryNav.find((item) => item.id === activeView);
    return found ? found.label : "Dashboard";
  }, [activeView]);

  const handleNavigate = (view: View) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSession = useCallback((user: AuthUser | null) => {
    setAuthUser(user);
    setIsQuickLogOpen(false);
    setIsBarcodeOpen(false);
    setSelectedMealId(null);
  }, []);
  const handleExpired = useCallback(() => {
    handleSession(null);
    setIsAccountOpen(true);
  }, [handleSession]);
  const settings = useNutritionSettings(authUser?.id, handleExpired);
  const activeSettings = settings.current?.data;
  const timeZone = activeSettings?.preferences.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const userProfile: UserProfile = {
    name: authUser?.name ?? authUser?.email ?? "Guest",
    email: authUser?.email ?? "",
    avatarText: (authUser?.name ?? authUser?.email ?? "G").slice(0, 1).toUpperCase(),
    accountType: authUser ? "Account" : "Guest",
    memberSince: "",
    dietaryPreference: activeSettings?.preferences.dietaryPreference ?? "None set",
    allergies: activeSettings?.preferences.foodExclusions ?? [],
    nutritionInterests: activeSettings?.preferences.foodPreferences ?? [],
    goals: activeSettings?.goals ?? DEFAULT_GOALS,
  };
  const needsSettings = ["dashboard", "diary", "insights", "profile"].includes(activeView);
  const refreshMeals = () => setMealRevision((value) => value + 1);
  const handleSavedMeal = (meal: SavedMeal) => {
    refreshMeals();
    setSelectedMealId(meal.id);
    setToastMessage(`"${meal.name}" saved to your Food Diary`);
  };
  const openQuickLog = () => {
    if (authUser) setIsQuickLogOpen(true);
    else setIsAccountOpen(true);
  };
  const openBarcode = () => {
    if (authUser) setIsBarcodeOpen(true);
    else setIsAccountOpen(true);
  };

  const handleSendMessage = (content: string) => {
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content,
    };

    let aiReply = "Based on today’s 3 logged meals (Eggs, Phở bò, and Greek yogurt), your protein distribution is well-spaced throughout the day. For dinner, a grilled salmon or tofu plate with steamed gai lan (Chinese broccoli) will fulfill your fiber and healthy fat goals without excess sodium.";
    if (content.toLowerCase().includes("fiber")) {
      aiReply = "You currently have 16g of dietary fiber logged today (target: 28g). Adding half an avocado, chia seeds, or a side of edamame with your dinner will easily bridge the remaining 12g gap.";
    } else if (content.toLowerCase().includes("plant")) {
      aiReply = "You have logged 4 plant foods today (banana, herbs, bean sprouts, blueberries). Simple ways to increase variety: sprinkle pumpkin seeds on snacks, add cilantro/mint to soups, or toss spinach into eggs.";
    } else if (content.toLowerCase().includes("phở") || content.toLowerCase().includes("glycemic")) {
      aiReply = "Your Phở Bò meal contains 52g carbs from fresh flat rice noodles paired with 28g protein from beef. The presence of lean beef and bean sprouts naturally buffers glycemic response, slowing carbohydrate absorption.";
    }

    const assistantMsg: ChatMessage = {
      id: `assistant-${Date.now()}`,
      role: "assistant",
      content: aiReply,
      meta: "Grounded in USDA & Vietnamese food tables",
    };

    setChatMessages((prev) => [...prev, userMsg, assistantMsg]);
  };

  const handleExportData = async () => {
    if (!authUser || !activeSettings) return;
    const date = localDay(new Date(), timeZone);
    const habits = await getDailyHabits(date, timeZone).catch(() => null);
    if (!habits) {
      setToastMessage("Could not load today’s habits for export. Try again.");
      return;
    }
    const dataObj = {
      user: { name: authUser.name, email: authUser.email },
      ...activeSettings,
      habits: { date, ...habits },
      exportedAt: new Date().toISOString(),
    };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(dataObj, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `nutriai-settings-${date}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setToastMessage("Your nutrition data has been exported (JSON)");
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onNavigate={handleNavigate}
        userName={userProfile.name}
      />

      <div className="app-main">
        <TopBar
          title={activeTitle}
          onOpenSearch={() => setIsCommandPaletteOpen(true)}
          onNavigate={handleNavigate}
          avatarText={userProfile.avatarText}
        />

        <main className="page-content-wrapper">
          <Button disabled={checkingSession} onClick={() => setIsAccountOpen(true)}>
            {authUser ? "Account" : "Sign in"}
          </Button>
          {activeView !== "food-reviews" && (
            <Button onClick={() => handleNavigate("food-reviews")}>
              Food data reviews
            </Button>
          )}
          {activeView === "food-reviews" && <ReviewWorkspace onSession={handleSession} />}
          {authUser && needsSettings && !settings.current && <p role="status">Loading nutrition settings…</p>}
          {authUser && needsSettings && settings.current?.data === null && (
            <section className="card">
              <p role="alert">Could not load your nutrition settings.</p>
              <Button onClick={settings.reload}>Try again</Button>
            </section>
          )}
          {activeView === "dashboard" && authUser && activeSettings && (
            <DashboardView
              key={`${authUser.id}:${timeZone}`}
              goals={activeSettings.goals}
              timeZone={timeZone}
              revision={mealRevision}
              onSelectMeal={(id) => {
                setSelectedMealId(id);
                handleNavigate("diary");
              }}
              onNavigate={handleNavigate}
              onExpired={handleExpired}
            />
          )}

          {activeView === "dashboard" && !authUser && (
            <section className="card">
              <h2>Today’s nutrition</h2>
              {checkingSession ? <p role="status">Checking your session…</p> : (
                <p>Sign in to see your meals and daily nutrition totals.</p>
              )}
            </section>
          )}

          {activeView === "analyze" && authUser && (
            <AnalyzeView onOpenManual={openQuickLog} onMealSaved={handleSavedMeal} />
          )}

          {activeView === "diary" && authUser && activeSettings &&
            <AccountDiary key={authUser.id} timeZone={timeZone} revision={mealRevision} selectedId={selectedMealId}
              onSelect={setSelectedMealId} onWrite={refreshMeals} onNew={openQuickLog}
              onOpenBarcode={openBarcode} onExpired={handleExpired} />}

          {(activeView === "analyze" || activeView === "diary") && !authUser && (
            <section className="card">
              {checkingSession ? <p role="status">Checking your session…</p> : (
                <>
                  <h2>{activeView === "diary" ? "Food Diary" : "Analyze a meal"}</h2>
                  <p>Sign in to log meals and view your saved entries.</p>
                  <Button variant="primary" onClick={() => setIsAccountOpen(true)}>Sign in</Button>
                </>
              )}
            </section>
          )}

          {activeView === "insights" && authUser && activeSettings && (
            <InsightsView key={`${authUser.id}:${timeZone}`} timeZone={timeZone} revision={mealRevision}
              onOpenDiary={() => handleNavigate("diary")} onExpired={handleExpired} />
          )}
          {activeView === "insights" && !authUser && (
            <section className="card">
              <h2>Weekly nutrition</h2>
              {checkingSession ? <p role="status">Checking your session…</p> : (
                <p>Sign in to see trends from your saved meals.</p>
              )}
            </section>
          )}

          {activeView === "assistant" && (
            <AssistantView
              messages={chatMessages}
              onSendMessage={handleSendMessage}
              onLogSuggestedMeal={openQuickLog}
              meals={initialMeals}
              userProfile={userProfile}
            />
          )}

          {activeView === "recipes" && (
            <RecipesView onLogMealFromRecipe={openQuickLog} />
          )}

          {activeView === "profile" && authUser && activeSettings && (
            <ProfileView
              key={authUser.id}
              user={authUser}
              settings={activeSettings}
              onSave={settings.save}
              onExportData={handleExportData}
            />
          )}
          {activeView === "profile" && !authUser && (
            <section className="card">
              <h2>Profile & settings</h2>
              {checkingSession ? <p role="status">Checking your session…</p> : (
                <p>Sign in to manage your nutrition goals and preferences.</p>
              )}
            </section>
          )}
        </main>
      </div>

      <BottomNav
        activeView={activeView}
        onNavigate={handleNavigate}
      />

      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={handleNavigate}
        onOpenQuickLog={openQuickLog}
        onOpenBarcode={openBarcode}
      />

      {isAccountOpen && <AccountModal user={authUser} onSession={handleSession} onClose={() => setIsAccountOpen(false)} />}
      {isQuickLogOpen && authUser && (
        <QuickLogModal onClose={() => setIsQuickLogOpen(false)} onSaveMeal={handleSavedMeal} onExpired={handleExpired} />
      )}

      {isBarcodeOpen && authUser && (
        <BarcodeScannerModal onClose={() => setIsBarcodeOpen(false)} onSaveMeal={handleSavedMeal}
          onExpired={handleExpired} onManual={() => { setIsBarcodeOpen(false); openQuickLog(); }} />
      )}

      <Toast
        message={toastMessage}
        onClose={() => setToastMessage(null)}
      />
    </div>
  );
}
