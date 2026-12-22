/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { 
  Sparkles, Gift, 
  Search, Trash2, Star, RefreshCw, ArrowUpRight, ArrowDownRight
} from 'lucide-react';
import { GoogleGenAI } from '@google/genai';

interface PetItem {
  id: string;
  name: string;
  category: string;
  value: number;
  demand: number; // 1 to 3
  rarity: string;
  image_url?: string;
  amvgg_verified?: boolean;
  elvebredd_verified?: boolean;
  history?: { date: string; value: number; change: string }[];
  trend?: '+' | '-';
  percentChange?: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'calculator' | 'values' | 'value-updates' | 'trades' | 'giveaways' | 'ai-advisor'>('calculator');
  const [pets, setPets] = useState<PetItem[]>([
    { 
      id: '1', name: 'Royal Moon Egg', category: 'eggs', value: 45, demand: 3, rarity: 'Legendary', 
      history: [{ date: 'Saturday, 19 Dec 2026', value: 45, change: '+68%' }, { date: 'Friday, 18 Dec 2026', value: 27, change: '+15%' }],
      trend: '+', percentChange: '+68%'
    },
    { 
      id: '2', name: 'Royal Aztec Egg', category: 'eggs', value: 40, demand: 3, rarity: 'Legendary', 
      history: [{ date: 'Saturday, 19 Dec 2026', value: 40, change: '+63%' }, { date: 'Friday, 18 Dec 2026', value: 24, change: '+10%' }],
      trend: '+', percentChange: '+63%'
    },
    { 
      id: '3', name: 'Christmas Pudding Pup', category: 'pets', value: 75, demand: 3, rarity: 'Ultra-Rare', 
      history: [{ date: 'Saturday, 19 Dec 2026', value: 75, change: '+33%' }, { date: 'Friday, 18 Dec 2026', value: 56, change: '+5%' }],
      trend: '+', percentChange: '+33%'
    },
    { 
      id: '4', name: 'Danger Egg', category: 'eggs', value: 30, demand: 2, rarity: 'Legendary', 
      history: [{ date: 'Saturday, 19 Dec 2026', value: 30, change: '+33%' }, { date: 'Friday, 18 Dec 2026', value: 22, change: '0%' }],
      trend: '+', percentChange: '+33%'
    },
    { 
      id: '5', name: 'Reindeer Dragon', category: 'pets', value: 120, demand: 1, rarity: 'Legendary', 
      history: [{ date: 'Saturday, 19 Dec 2026', value: 120, change: '-72%' }, { date: 'Friday, 18 Dec 2026', value: 430, change: '-10%' }],
      trend: '-', percentChange: '-72%'
    },
    { 
      id: '6', name: 'Werewolf', category: 'pets', value: 90, demand: 2, rarity: 'Ultra-Rare', 
      history: [{ date: 'Saturday, 19 Dec 2026', value: 90, change: '-30%' }, { date: 'Friday, 18 Dec 2026', value: 128, change: '-5%' }],
      trend: '-', percentChange: '-30%'
    },
    { id: '7', name: 'Shadow Dragon', category: 'pets', value: 1250, demand: 3, rarity: 'Legendary', history: [{ date: 'Saturday, 19 Dec 2026', value: 1250, change: '+2%' }], trend: '+', percentChange: '+2%' },
    { id: '8', name: 'Bat Dragon', category: 'pets', value: 1100, demand: 3, rarity: 'Legendary', history: [{ date: 'Saturday, 19 Dec 2026', value: 1100, change: '+1%' }], trend: '+', percentChange: '+1%' },
    { id: '9', name: 'Frost Dragon', category: 'pets', value: 650, demand: 3, rarity: 'Legendary', history: [{ date: 'Saturday, 19 Dec 2026', value: 650, change: '0%' }], trend: '+', percentChange: '0%' },
    { id: '10', name: 'Giraffe', category: 'pets', value: 580, demand: 2, rarity: 'Legendary', history: [{ date: 'Saturday, 19 Dec 2026', value: 580, change: '-1%' }], trend: '-', percentChange: '-1%' },
    { id: '11', name: 'Turtle', category: 'pets', value: 130, demand: 3, rarity: 'Legendary', history: [{ date: 'Saturday, 19 Dec 2026', value: 130, change: '+5%' }], trend: '+', percentChange: '+5%' },
    { id: '12', name: 'Dog', category: 'pets', value: 0.02, demand: 1, rarity: 'Common', history: [{ date: 'Saturday, 19 Dec 2026', value: 0.02, change: '+100%' }, { date: 'Friday, 18 Dec 2026', value: 0.01, change: '0%' }], trend: '+', percentChange: '+100%' },
  ]);

  // WFL Calculator State
  const [myOffer, setMyOffer] = useState<PetItem[]>([]);
  const [theirOffer, setTheirOffer] = useState<PetItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [updateSearchQuery, setUpdateSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  // Calculator Unit & Tier Toggles
  const [calcSource, setCalcSource] = useState<'elve' | 'amvgg'>('elve');
  const [calcMode, setCalcMode] = useState<'normal' | 'baseless' | 'ridepot' | 'frost'>('normal');

  // AI Advisor State
  const [aiAnalysis, setAiAnalysis] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Calculations with unit multipliers
  const getAdjustedValue = (pet: PetItem) => {
    let val = pet.value;
    if (calcSource === 'amvgg') val *= 1.05;
    if (calcMode === 'baseless') val *= 0.9;
    if (calcMode === 'ridepot') val *= 0.95;
    if (calcMode === 'frost') val /= 329;
    return Number(val.toFixed(2));
  };

  const myTotalValue = useMemo(() => myOffer.reduce((acc, item) => acc + getAdjustedValue(item), 0), [myOffer, calcSource, calcMode]);
  const theirTotalValue = useMemo(() => theirOffer.reduce((acc, item) => acc + getAdjustedValue(item), 0), [theirOffer, calcSource, calcMode]);
  const diff = theirTotalValue - myTotalValue;

  const wflVerdict = useMemo(() => {
    if (myOffer.length === 0 && theirOffer.length === 0) return { label: 'Add Items', color: 'text-slate-400 bg-slate-800/50 border-slate-700' };
    if (diff > 50) return { label: 'BIG WIN 🎉', color: 'text-emerald-400 bg-emerald-950/40 border-emerald-800/60' };
    if (diff >= 10) return { label: 'WIN 👍', color: 'text-emerald-300 bg-emerald-950/30 border-emerald-800/40' };
    if (diff >= -10 && diff <= 10) return { label: 'FAIR 🤝', color: 'text-amber-300 bg-amber-950/30 border-amber-800/40' };
    if (diff >= -50) return { label: 'LOSE 📉', color: 'text-rose-300 bg-rose-950/30 border-rose-800/40' };
    return { label: 'BIG LOSE 💀', color: 'text-rose-400 bg-rose-950/40 border-rose-800/60' };
  }, [diff, myOffer.length, theirOffer.length]);

  const filteredPets = useMemo(() => {
    return pets.filter(p => {
      const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCat = selectedCategory === 'all' || p.category === selectedCategory;
      return matchesSearch && matchesCat;
    });
  }, [pets, searchQuery, selectedCategory]);

  const updateFilteredPets = useMemo(() => {
    return pets.filter(p => p.name.toLowerCase().includes(updateSearchQuery.toLowerCase()));
  }, [pets, updateSearchQuery]);

  const addToOffer = (pet: PetItem, side: 'my' | 'their') => {
    if (side === 'my') {
      if (myOffer.length < 18) setMyOffer([...myOffer, pet]);
    } else {
      if (theirOffer.length < 18) setTheirOffer([...theirOffer, pet]);
    }
  };

  const removeFromOffer = (index: number, side: 'my' | 'their') => {
    if (side === 'my') {
      setMyOffer(myOffer.filter((_, i) => i !== index));
    } else {
      setTheirOffer(theirOffer.filter((_, i) => i !== index));
    }
  };

  const runAiAdvisor = async () => {
    if (myOffer.length === 0 && theirOffer.length === 0) {
      setAiAnalysis('Please add some items to your offer and their offer first!');
      return;
    }
    setIsAnalyzing(true);
    setAiAnalysis('Analyzing trade demand, value trends, and rarity shifts...');
    try {
      const ai = new GoogleGenAI();
      const myNames = myOffer.map(p => `${p.name} (Value: ${getAdjustedValue(p)}, Demand: ${p.demand})`).join(', ');
      const theirNames = theirOffer.map(p => `${p.name} (Value: ${getAdjustedValue(p)}, Demand: ${p.demand})`).join(', ');
      
      const prompt = `You are an expert Adopt Me trading analyst. Analyze this trade:
My Offer: [${myNames}] (Total Value: ${myTotalValue})
Their Offer: [${theirNames}] (Total Value: ${theirTotalValue})

Provide a concise, expert WFL verdict, liquidity/demand analysis, and advice on whether to accept, decline, or ask for adds. Keep it punchy and professional.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
      });

      setAiAnalysis(response.text || 'Trade analysis completed successfully.');
    } catch (err: any) {
      setAiAnalysis(`AI analysis error: ${err.message || 'Unable to connect to Gemini AI.'}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Top Navbar */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-50 px-4 lg:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-pink-600 to-violet-600 flex items-center justify-center shadow-lg shadow-pink-600/20">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-black tracking-wider bg-gradient-to-r from-pink-400 via-purple-300 to-indigo-400 bg-clip-text text-transparent">AMGV</h1>
            <p className="text-xs text-slate-400">Adopt Me Glitch Values & Trading Hub</p>
          </div>
        </div>

        {/* Navigation Tabs (WFL Chat & Suggest removed as requested) */}
        <nav className="hidden md:flex items-center gap-1 bg-slate-950/60 p-1 rounded-xl border border-slate-800">
          <button onClick={() => setActiveTab('calculator')} className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${activeTab === 'calculator' ? 'bg-pink-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}>
            WFL Calculator
          </button>
          <button onClick={() => setActiveTab('values')} className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${activeTab === 'values' ? 'bg-pink-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}>
            Value List
          </button>
          <button onClick={() => setActiveTab('value-updates')} className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${activeTab === 'value-updates' ? 'bg-pink-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}>
            Value Updates
          </button>
          <button onClick={() => setActiveTab('ai-advisor')} className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${activeTab === 'ai-advisor' ? 'bg-pink-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}>
            <Sparkles className="w-3.5 h-3.5 text-pink-300" /> AI Trade Advisor
          </button>
          <button onClick={() => setActiveTab('trades')} className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${activeTab === 'trades' ? 'bg-pink-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}>
            Trade Board
          </button>
          <button onClick={() => setActiveTab('giveaways')} className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${activeTab === 'giveaways' ? 'bg-pink-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}>
            Giveaways
          </button>
        </nav>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 text-xs text-emerald-400 bg-emerald-950/40 border border-emerald-800/60 px-3 py-1.5 rounded-full">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            Live Market Sync: Active
          </div>
        </div>
      </header>

      {/* Mobile Nav */}
      <div className="flex md:hidden overflow-x-auto gap-2 p-3 bg-slate-900 border-b border-slate-800">
        <button onClick={() => setActiveTab('calculator')} className={`px-3 py-1.5 whitespace-nowrap rounded-lg text-xs font-semibold ${activeTab === 'calculator' ? 'bg-pink-600 text-white' : 'text-slate-400'}`}>Calculator</button>
        <button onClick={() => setActiveTab('values')} className={`px-3 py-1.5 whitespace-nowrap rounded-lg text-xs font-semibold ${activeTab === 'values' ? 'bg-pink-600 text-white' : 'text-slate-400'}`}>Values</button>
        <button onClick={() => setActiveTab('value-updates')} className={`px-3 py-1.5 whitespace-nowrap rounded-lg text-xs font-semibold ${activeTab === 'value-updates' ? 'bg-pink-600 text-white' : 'text-slate-400'}`}>Value Updates</button>
        <button onClick={() => setActiveTab('ai-advisor')} className={`px-3 py-1.5 whitespace-nowrap rounded-lg text-xs font-semibold ${activeTab === 'ai-advisor' ? 'bg-pink-600 text-white' : 'text-slate-400'}`}>AI Advisor</button>
        <button onClick={() => setActiveTab('trades')} className={`px-3 py-1.5 whitespace-nowrap rounded-lg text-xs font-semibold ${activeTab === 'trades' ? 'bg-pink-600 text-white' : 'text-slate-400'}`}>Trades</button>
        <button onClick={() => setActiveTab('giveaways')} className={`px-3 py-1.5 whitespace-nowrap rounded-lg text-xs font-semibold ${activeTab === 'giveaways' ? 'bg-pink-600 text-white' : 'text-slate-400'}`}>Giveaways</button>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 p-4 lg:p-8 max-w-7xl mx-auto w-full">
        {activeTab === 'calculator' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Offers (8 cols) */}
            <div className="lg:col-span-8 flex flex-col gap-6">
              {/* Calculator Unit & Tier Controls */}
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                  <button onClick={() => setCalcSource('elve')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${calcSource === 'elve' ? 'bg-pink-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>ELVE</button>
                  <button onClick={() => setCalcSource('amvgg')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${calcSource === 'amvgg' ? 'bg-pink-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>AMVGG</button>
                </div>
                <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                  <button onClick={() => setCalcMode('normal')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${calcMode === 'normal' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>Normal</button>
                  <button onClick={() => setCalcMode('baseless')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${calcMode === 'baseless' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>Baseless</button>
                  <button onClick={() => setCalcMode('ridepot')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${calcMode === 'ridepot' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>Ride Pot</button>
                  <button onClick={() => setCalcMode('frost')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${calcMode === 'frost' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>Frost</button>
                </div>
              </div>

              {/* Verdict Banner */}
              <div className={`p-4 rounded-2xl border flex items-center justify-between backdrop-blur ${wflVerdict.color}`}>
                <div>
                  <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Trade Verdict</span>
                  <div className="text-2xl font-black">{wflVerdict.label}</div>
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-400 block">Value Difference</span>
                  <span className={`text-xl font-bold ${diff >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {diff >= 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)} pts
                  </span>
                </div>
              </div>

              {/* Two Sided Slots */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* My Offer */}
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm text-pink-400 flex items-center gap-2">
                      My Offer ({myOffer.length}/18)
                    </h3>
                    <span className="text-sm font-semibold bg-slate-800 px-3 py-1 rounded-lg text-slate-200">
                      Value: {myTotalValue.toFixed(2)}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 min-h-[220px] bg-slate-950/50 p-3 rounded-xl border border-slate-900 overflow-y-auto max-h-[300px]">
                    {myOffer.map((pet, idx) => (
                      <div key={idx} className="relative group bg-slate-900 border border-slate-800 rounded-xl p-2 flex flex-col items-center justify-between text-center hover:border-pink-500/50 transition-all">
                        <span className="text-xs font-bold truncate w-full">{pet.name}</span>
                        <span className="text-xs text-pink-400 font-semibold">{getAdjustedValue(pet)}</span>
                        <button onClick={() => removeFromOffer(idx, 'my')} className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {myOffer.length === 0 && (
                      <div className="col-span-3 flex flex-col items-center justify-center text-slate-500 text-xs py-12">
                        Click pets from the catalog on the right to add to your offer
                      </div>
                    )}
                  </div>
                  <button onClick={() => setMyOffer([])} className="text-xs text-slate-400 hover:text-rose-400 transition-colors text-right">Clear Offer</button>
                </div>

                {/* Their Offer */}
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm text-indigo-400 flex items-center gap-2">
                      Their Offer ({theirOffer.length}/18)
                    </h3>
                    <span className="text-sm font-semibold bg-slate-800 px-3 py-1 rounded-lg text-slate-200">
                      Value: {theirTotalValue.toFixed(2)}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 min-h-[220px] bg-slate-950/50 p-3 rounded-xl border border-slate-900 overflow-y-auto max-h-[300px]">
                    {theirOffer.map((pet, idx) => (
                      <div key={idx} className="relative group bg-slate-900 border border-slate-800 rounded-xl p-2 flex flex-col items-center justify-between text-center hover:border-indigo-500/50 transition-all">
                        <span className="text-xs font-bold truncate w-full">{pet.name}</span>
                        <span className="text-xs text-indigo-400 font-semibold">{getAdjustedValue(pet)}</span>
                        <button onClick={() => removeFromOffer(idx, 'their')} className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {theirOffer.length === 0 && (
                      <div className="col-span-3 flex flex-col items-center justify-center text-slate-500 text-xs py-12">
                        Click pets from the catalog on the right to add to their offer
                      </div>
                    )}
                  </div>
                  <button onClick={() => setTheirOffer([])} className="text-xs text-slate-400 hover:text-rose-400 transition-colors text-right">Clear Offer</button>
                </div>
              </div>
            </div>

            {/* Right: Catalog Picker (4 cols) */}
            <div className="lg:col-span-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-4 flex flex-col gap-4 h-[calc(100vh-140px)] sticky top-20">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">Pet Catalog</h3>
                <span className="text-xs text-slate-400">{filteredPets.length} items</span>
              </div>

              {/* Search & Filter */}
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
                  <input 
                    type="text" 
                    placeholder="Search pets..." 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-pink-500"
                  />
                </div>
                <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs">
                  <button onClick={() => setSelectedCategory('all')} className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap ${selectedCategory === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'}`}>All</button>
                  <button onClick={() => setSelectedCategory('pets')} className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap ${selectedCategory === 'pets' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'}`}>Pets</button>
                </div>
              </div>

              {/* Catalog List */}
              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {filteredPets.map((pet) => (
                  <div key={pet.id} className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-2.5 flex items-center justify-between hover:border-slate-700 transition-all">
                    <div>
                      <h4 className="font-semibold text-xs text-slate-200">{pet.name}</h4>
                      <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                        <span className="text-pink-400 font-semibold">{getAdjustedValue(pet)} pts</span>
                        <span>·</span>
                        <span>Demand: {pet.demand}/3</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => addToOffer(pet, 'my')} title="Add to My Offer" className="px-2.5 py-1 rounded-lg bg-pink-600/20 text-pink-400 hover:bg-pink-600 hover:text-white text-xs font-semibold transition-all">
                        + My
                      </button>
                      <button onClick={() => addToOffer(pet, 'their')} title="Add to Their Offer" className="px-2.5 py-1 rounded-lg bg-indigo-600/20 text-indigo-400 hover:bg-indigo-600 hover:text-white text-xs font-semibold transition-all">
                        + Their
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'value-updates' && (
          <div className="flex flex-col gap-8 max-w-5xl mx-auto">
            {/* Header & Search */}
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-slate-900/80 border border-slate-800 p-6 rounded-2xl">
              <div>
                <h2 className="text-2xl font-black bg-gradient-to-r from-pink-400 to-violet-400 bg-clip-text text-transparent">Value Updates & Market Trends</h2>
                <p className="text-xs text-slate-400 mt-1">Search any pet to view its historical value updates, Elve/AMVGG shifts, and price changes day-over-day.</p>
              </div>
              <div className="relative w-full md:w-80">
                <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-500" />
                <input 
                  type="text" 
                  placeholder="Search pet for value history (e.g. Dog, Shadow)..." 
                  value={updateSearchQuery}
                  onChange={(e) => setUpdateSearchQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-pink-500"
                />
              </div>
            </div>

            {/* If searching or showing search results */}
            {updateSearchQuery.trim() && (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col gap-4">
                <h3 className="text-sm font-bold text-pink-400">Search Results & Value History</h3>
                <div className="space-y-4">
                  {updateFilteredPets.map(pet => (
                    <div key={pet.id} className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center font-bold text-pink-400">
                          {pet.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <h4 className="font-bold text-base">{pet.name}</h4>
                          <span className="text-xs text-slate-400">Current Value: <strong className="text-pink-400">{pet.value} pts</strong> ({pet.rarity})</span>
                        </div>
                      </div>
                      <div className="flex-1 w-full md:w-auto overflow-x-auto">
                        <div className="flex items-center gap-2">
                          {pet.history?.map((h, i) => (
                            <div key={i} className="bg-slate-900 border border-slate-800 px-3 py-2 rounded-xl text-xs flex flex-col gap-0.5 min-w-[140px]">
                              <span className="text-[10px] text-slate-400">{h.date}</span>
                              <div className="flex items-center justify-between font-bold">
                                <span>{h.value} pts</span>
                                <span className={h.change.startsWith('+') ? 'text-emerald-400' : h.change.startsWith('-') ? 'text-rose-400' : 'text-slate-300'}>
                                  {h.change}
                                </span>
                              </div>
                            </div>
                          )) || <span className="text-xs text-slate-500">No recent historical changes recorded</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                  {updateFilteredPets.length === 0 && (
                    <div className="text-center py-8 text-xs text-slate-500">No pets found matching "{updateSearchQuery}"</div>
                  )}
                </div>
              </div>
            )}

            {/* Latest Changes Date Accordion / Pill */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Saturday, 19 December 2026</span>
              <span className="text-xs font-bold text-pink-400 bg-pink-950/40 border border-pink-800/50 px-3 py-1 rounded-full">99 changes recorded</span>
            </div>

            {/* Trends Last 7 Days (Matching user screenshot) */}
            <div className="space-y-4">
              <h3 className="text-lg font-bold text-slate-200">Trends last 7 days</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Top Risers */}
                <div className="space-y-2">
                  {pets.filter(p => p.trend === '+').slice(0, 4).map((pet, idx) => (
                    <div key={idx} className="bg-slate-900/70 border border-slate-800/80 rounded-full px-5 py-3.5 flex items-center justify-between shadow-lg">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center font-bold text-xs text-emerald-400">
                          <ArrowUpRight className="w-4 h-4" />
                        </div>
                        <span className="font-bold text-sm text-slate-200">{pet.name}</span>
                      </div>
                      <span className="font-black text-sm text-emerald-400">{pet.percentChange}</span>
                    </div>
                  ))}
                </div>

                {/* Top Fallers */}
                <div className="space-y-2">
                  {pets.filter(p => p.trend === '-').slice(0, 4).map((pet, idx) => (
                    <div key={idx} className="bg-slate-900/70 border border-slate-800/80 rounded-full px-5 py-3.5 flex items-center justify-between shadow-lg">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center font-bold text-xs text-rose-400">
                          <ArrowDownRight className="w-4 h-4" />
                        </div>
                        <span className="font-bold text-sm text-slate-200">{pet.name}</span>
                      </div>
                      <span className="font-black text-sm text-rose-400">{pet.percentChange}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ai-advisor' && (
          <div className="max-w-3xl mx-auto bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col gap-6">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-pink-600 to-violet-600 flex items-center justify-center shadow-lg shadow-pink-600/20">
                <Sparkles className="w-7 h-7 text-white" />
              </div>
              <div>
                <h2 className="text-xl font-bold">Gemini AI Trade Advisor</h2>
                <p className="text-xs text-slate-400">Get instant expert AI analysis on your current WFL trade offer</p>
              </div>
            </div>

            <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Current Trade Summary</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                  <span className="text-pink-400 font-bold block mb-1">My Offer ({myOffer.length} items - {myTotalValue.toFixed(2)} pts)</span>
                  <p className="text-slate-300">{myOffer.map(p => p.name).join(', ') || 'No items selected'}</p>
                </div>
                <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                  <span className="text-indigo-400 font-bold block mb-1">Their Offer ({theirOffer.length} items - {theirTotalValue.toFixed(2)} pts)</span>
                  <p className="text-slate-300">{theirOffer.map(p => p.name).join(', ') || 'No items selected'}</p>
                </div>
              </div>
            </div>

            <button 
              onClick={runAiAdvisor}
              disabled={isAnalyzing}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 font-bold text-sm text-white shadow-lg shadow-pink-600/20 hover:opacity-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isAnalyzing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {isAnalyzing ? 'Analyzing with Gemini AI...' : 'Ask AI Trade Advisor'}
            </button>

            {aiAnalysis && (
              <div className="bg-slate-950 border border-pink-500/30 rounded-xl p-5 text-sm text-slate-200 leading-relaxed whitespace-pre-wrap shadow-inner">
                <div className="font-bold text-xs uppercase tracking-wider text-pink-400 mb-2 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> AI Expert Verdict
                </div>
                {aiAnalysis}
              </div>
            )}
          </div>
        )}

        {activeTab === 'values' && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold">Adopt Me Value List</h2>
                <p className="text-xs text-slate-400">Verified values and demand ratings updated in real-time from AMVGG & Elvebredd</p>
              </div>
              <div className="relative w-full md:w-72">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
                <input 
                  type="text" 
                  placeholder="Search value list..." 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-pink-500"
                />
              </div>
            </div>

            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400 bg-slate-950/50">
                    <th className="p-4 font-semibold">Pet Name</th>
                    <th className="p-4 font-semibold">Rarity</th>
                    <th className="p-4 font-semibold">Value</th>
                    <th className="p-4 font-semibold">Demand</th>
                    <th className="p-4 font-semibold">Sources</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-xs">
                  {filteredPets.map((pet) => (
                    <tr key={pet.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="p-4 font-bold text-slate-200 flex items-center gap-2">
                        {pet.name}
                      </td>
                      <td className="p-4 text-slate-400">{pet.rarity}</td>
                      <td className="p-4 font-bold text-pink-400">{pet.value} pts</td>
                      <td className="p-4">
                        <div className="flex items-center gap-1 text-amber-400">
                          {Array.from({ length: pet.demand }).map((_, i) => (
                            <Star key={i} className="w-3.5 h-3.5 fill-amber-400" />
                          ))}
                        </div>
                      </td>
                      <td className="p-4 text-emerald-400 font-medium">AMVGG · Elvebredd</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'trades' && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold">Community Trade Board</h2>
                <p className="text-xs text-slate-400">Browse live trading offers from collectors worldwide</p>
              </div>
              <button onClick={() => alert('Trade post modal opened')} className="px-4 py-2 rounded-xl bg-pink-600 font-bold text-xs text-white shadow-md hover:bg-pink-500 transition-all flex items-center gap-1.5">
                + Post Trade
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { user: 'ShadowKing', offering: 'Shadow Dragon', requesting: '3x Bat Dragons + Owl', time: '4m ago' },
                { user: 'NeonCollector', offering: 'Mega Neon Frost', requesting: 'Shadow Dragon + Owl + Giraffe', time: '12m ago' },
                { user: 'AdoptMePro', offering: 'Cow + Turtle', requesting: 'Albino Monkey', time: '25m ago' },
              ].map((trade, idx) => (
                <div key={idx} className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-200">@{trade.user}</span>
                    <span className="text-xs text-slate-500">{trade.time}</span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-900">
                      <span className="text-pink-400 font-semibold block mb-0.5">Offering:</span>
                      <span className="text-slate-200">{trade.offering}</span>
                    </div>
                    <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-900">
                      <span className="text-indigo-400 font-semibold block mb-0.5">Requesting:</span>
                      <span className="text-slate-200">{trade.requesting}</span>
                    </div>
                  </div>
                  <button onClick={() => alert(`Offer sent to @${trade.user}!`)} className="w-full py-2 rounded-xl bg-slate-800 hover:bg-pink-600 font-semibold text-xs text-white transition-all">
                    Send Trade Offer
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'giveaways' && (
          <div className="max-w-3xl mx-auto bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col gap-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-pink-600 to-violet-600 flex items-center justify-center mx-auto shadow-lg shadow-pink-600/20">
              <Gift className="w-8 h-8 text-white animate-bounce" />
            </div>
            <div>
              <h2 className="text-2xl font-black">Active Giveaway: Mega Neon Shadow Dragon</h2>
              <p className="text-xs text-slate-400 mt-1">Hosted by AMGV Official Community</p>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 max-w-md mx-auto w-full">
              <span className="text-xs text-slate-400 block mb-1">Time Remaining</span>
              <div className="text-3xl font-black text-pink-400 mb-4">04h : 22m : 18s</div>
              <button onClick={() => alert('Successfully entered giveaway!')} className="w-full py-3 rounded-xl bg-pink-600 font-bold text-sm text-white shadow-lg shadow-pink-600/20 hover:bg-pink-500 transition-all">
                Enter Giveaway Now
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
