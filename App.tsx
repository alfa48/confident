import React, { useState, useEffect, useRef } from 'react';
import { AppView, ChatMode } from './types';
import { clearSession } from './services/geminiService';
import { ChatInterface } from './components/ChatInterface';
import { useIdentity } from './hooks/useIdentity';
import { findOrCreateRoom, subscribeToRoomStatus } from './services/firebaseService';

// SCREENS
import { OnboardingScreen } from './components/screens/OnboardingScreen';
import { HomeScreen } from './components/screens/HomeScreen';
import { MatchingScreen } from './components/screens/MatchingScreen';
import { ExpertIntroScreen } from './components/screens/ExpertIntroScreen';
import { HelpScreen } from './components/screens/HelpScreen';
import { FinishedScreen } from './components/screens/FinishedScreen';

const App: React.FC = () => {
  const { user, isInitializing, logout } = useIdentity();
  
  // App Navigation State
  const [currentView, setCurrentView] = useState<AppView>(AppView.ONBOARDING);
  
  // Chat State
  const [partnerName, setPartnerName] = useState('');
  const [chatMode, setChatMode] = useState<ChatMode>(ChatMode.STRANGER);
  const [roomId, setRoomId] = useState<string | null>(null);

  // Ref para guardar a assinatura do listener da sala
  const roomSubscriptionRef = useRef<(() => void) | null>(null);

  // Sync Onboarding/Home based on initialization
  useEffect(() => {
    if (!isInitializing && currentView === AppView.ONBOARDING) {
      setCurrentView(AppView.HOME);
    }
  }, [isInitializing, currentView]);

  // --- ACTIONS ---

  const startMatching = async () => {
    if (!user) return;
    
    setCurrentView(AppView.MATCHING);
    setChatMode(ChatMode.STRANGER);
    setPartnerName("Conectando..."); // Estado inicial de carregamento

    try {
      const { roomId: newRoomId, status, isCreator } = await findOrCreateRoom(user.id, user.username);
      setRoomId(newRoomId);

      // Função auxiliar para configurar o nome do parceiro quando a sala estiver ativa
      const handleRoomActive = (roomData: any) => {
         if (!user) return;
         
         // Se eu criei, o parceiro é quem entrou (joinedByUsername)
         // Se eu entrei, o parceiro é quem criou (createdByUsername)
         let pName = "";
         
         if (isCreator && roomData.joinedByUsername) {
            pName = roomData.joinedByUsername;
         } else if (!isCreator && roomData.createdByUsername) {
            pName = roomData.createdByUsername;
         }

         if (pName) {
            // Adiciona @ se não tiver
            const formattedName = pName.startsWith('@') ? pName : `@${pName}`;
            setPartnerName(formattedName);
         }
      };

      if (status === 'active') {
        // Entrou numa sala existente.
        // IMPORTANTE: Só mudamos para a tela de CHAT quando tivermos os dados (nome do parceiro).
        // Isso evita o flash de "Alguém" ou nome vazio.
        
        let isFirstLoad = true;
        roomSubscriptionRef.current = subscribeToRoomStatus(newRoomId, (roomData) => {
            if (roomData) {
               handleRoomActive(roomData);
               if (isFirstLoad) {
                  setCurrentView(AppView.CHAT);
                  isFirstLoad = false;
               }
            } else {
               // Sala deletada ou erro
               if (!isFirstLoad) handleEndChat();
            }
        });

      } else {
        // Criou uma sala e está esperando (status === 'waiting')
        // Fica na tela MATCHING, mas escuta mudanças na sala
        roomSubscriptionRef.current = subscribeToRoomStatus(newRoomId, (roomData) => {
          if (roomData && roomData.status === 'active') {
             // Alguém entrou!
             handleRoomActive(roomData);
             setCurrentView(AppView.CHAT);
          } else if (!roomData) {
             // Sala caiu
             handleEndChat();
          }
        });
      }

    } catch (error) {
      console.error("Erro no matching:", error);
      alert("Erro ao conectar. Tente novamente.");
      setCurrentView(AppView.HOME);
    }
  };

  const cancelMatching = () => {
    if (roomSubscriptionRef.current) roomSubscriptionRef.current();
    setRoomId(null);
    setCurrentView(AppView.HOME);
  };

  const startExpertSession = () => {
    setChatMode(ChatMode.EXPERT);
    setPartnerName("Conselheiro 24");
    setRoomId(null); // Expert não usa Firebase Rooms
    setCurrentView(AppView.CHAT);
  };

  const handleEndChat = () => {
    // Se for expert, limpa memória AI
    if (chatMode === ChatMode.EXPERT) {
      clearSession();
    }
    
    // Limpa listeners globais se existirem
    if (roomSubscriptionRef.current) {
        roomSubscriptionRef.current();
        roomSubscriptionRef.current = null;
    }
    
    // Não limpa o roomId imediatamente se quisermos usar no FinishedScreen (opcional),
    // mas aqui limpamos pois o FinishedScreen recebe os nomes via props
    setCurrentView(AppView.FINISHED);
  };

  const returnToHome = () => {
    setRoomId(null);
    setPartnerName('');
    setCurrentView(AppView.HOME);
  };

  // --- RENDERER (ROUTER) ---

  if (currentView === AppView.ONBOARDING || isInitializing) {
    return <OnboardingScreen />;
  }

  if (currentView === AppView.HOME) {
    return (
      <HomeScreen 
        user={user}
        onStartMatching={startMatching}
        onOpenExpertIntro={() => setCurrentView(AppView.EXPERT_INTRO)}
        onOpenHelp={() => setCurrentView(AppView.HELP)}
        onExit={logout}
      />
    );
  }

  if (currentView === AppView.HELP) {
    return (
      <HelpScreen 
        user={user}
        onBack={returnToHome}
      />
    );
  }

  if (currentView === AppView.MATCHING) {
    return <MatchingScreen onCancel={cancelMatching} />;
  }

  if (currentView === AppView.EXPERT_INTRO) {
    return (
      <ExpertIntroScreen 
        onBack={returnToHome}
        onStartSession={startExpertSession}
      />
    );
  }

  if (currentView === AppView.CHAT) {
    return (
      <ChatInterface 
        mode={chatMode} 
        partnerName={partnerName}
        roomId={roomId}
        user={user}
        onEndChat={handleEndChat} 
      />
    );
  }

  if (currentView === AppView.FINISHED) {
    return (
      <FinishedScreen 
        onComplete={returnToHome} 
        userUsername={user?.username || 'Anônimo'}
        partnerUsername={partnerName || 'Alguém'}
      />
    );
  }

  return null;
};

export default App;