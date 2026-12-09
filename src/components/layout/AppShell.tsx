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
import { initialMeals, initialUserProfile } from "../../data";
import type { ChatMessage, UserGoals, UserProfile, View } from "../../types";
import type { SavedMeal } from "../../services/mealService";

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
  const [userProfile, setUserProfile] = useState<UserProfile>(initialUserProfile);
  const [waterMl, setWaterMl] = useState(0);
  const [plantCount, setPlantCount] = useState(0);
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
    setWaterMl(0);
    setPlantCount(0);
  }, []);
  const handleExpired = useCallback(() => {
    handleSession(null);
    setIsAccountOpen(true);
  }, [handleSession]);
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

  const handleAddWater = (amount: number) => {
    setWaterMl((w) => Math.min(5000, w + amount));
    setToastMessage(`Added ${amount} ml water to your hydration tracker`);
  };

  const handleIncrementPlants = () => {
    setPlantCount((p) => Math.min(12, p + 1));
    setToastMessage("Added +1 plant food type to daily diversity score");
  };

  const handleUpdateGoals = (newGoals: UserGoals) => {
    setUserProfile((prev) => ({
      ...prev,
      goals: newGoals,
    }));
    setToastMessage("Daily nutrition targets updated");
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

  const handleExportData = () => {
    const dataObj = {
      userProfile,
      waterMl,
      plantCount,
      ...(authUser ? {} : { meals: initialMeals }),
      chatMessages,
      exportedAt: new Date().toISOString(),
    };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(dataObj, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `nutriai-data-${new Date().toISOString().slice(0, 10)}.json`);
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
          {activeView === "dashboard" && authUser && (
            <DashboardView
              key={authUser.id}
              goals={userProfile.goals}
              revision={mealRevision}
              waterMl={waterMl}
              plantCount={plantCount}
              onAddWater={handleAddWater}
              onIncrementPlants={handleIncrementPlants}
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

          {activeView === "diary" && authUser &&
            <AccountDiary key={authUser.id} revision={mealRevision} selectedId={selectedMealId}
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

          {activeView === "insights" && authUser && (
            <InsightsView key={authUser.id} revision={mealRevision}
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

          {activeView === "profile" && (
            <ProfileView
              userProfile={userProfile}
              onUpdateGoals={handleUpdateGoals}
              onExportData={handleExportData}
            />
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
