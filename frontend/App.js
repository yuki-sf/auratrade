import React, { useEffect, useState, useRef } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Dimensions, Modal, Platform } from 'react-native';
import { Wallet, Search, BarChart3, LineChart as LineIcon, TrendingUp, Layers, ShoppingCart, Star, Activity, Info, Trophy, BookOpen, LogOut } from 'lucide-react-native';
import Svg, { Rect, Line, Path } from 'react-native-svg';

const API_URL = "http://192.168.0.103:8000";
const screenWidth = Dimensions.get('window').width;
const CHART_HEIGHT = 200;

function AuthScreen({ onLogin }) {
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleAuth = async () => {
    if (!username || !password) return Alert.alert("Error", "Please fill all fields");
    setLoading(true);
    try {
      const endpoint = isLogin ? "/auth/login" : "/auth/signup";
      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: username.trim(), password })
      });
      const data = await res.json();
      if (data.status === "success") {
        if (!isLogin) Alert.alert("Success", "Account created! You have been granted ₹1,000,000 for paper trading.");
        onLogin(data.user_id);
      } else {
        Alert.alert("Error", data.message || "Authentication failed");
      }
    } catch (e) {
      Alert.alert("Network Error", "Could not connect to server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.webWrapper}>
      <View style={[styles.authContainer, styles.webContainer, { justifyContent: 'center' }]}>
        <Text style={styles.authTitle}>AURA<Text style={{ color: '#00FFA3' }}>TRADE</Text></Text>
        <Text style={styles.authSub}>Paper Trading Engine</Text>

        <View style={[styles.authCard, { maxWidth: 400, width: '100%', alignSelf: 'center' }]}>
          <TextInput
            style={styles.authInput}
            placeholder="Username"
            placeholderTextColor="#666"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
          />
          <TextInput
            style={styles.authInput}
            placeholder="Password"
            placeholderTextColor="#666"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />

          <TouchableOpacity style={styles.authBtn} onPress={handleAuth} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.authBtnText}>{isLogin ? "Sign In" : "Create Account"}</Text>}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setIsLogin(!isLogin)} style={{ marginTop: 20, alignItems: 'center' }}>
            <Text style={{ color: '#888' }}>
              {isLogin ? "New here? " : "Already have an account? "}
              <Text style={{ color: '#00FFA3', fontWeight: 'bold' }}>{isLogin ? "Sign Up" : "Login"}</Text>
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

export default function App() {
  const [loggedInUser, setLoggedInUser] = useState(null);

  if (!loggedInUser) {
    return <AuthScreen onLogin={setLoggedInUser} />;
  }

  return <MainApp USER_ID={loggedInUser} onLogout={() => setLoggedInUser(null)} />;
}

function MainApp({ USER_ID, onLogout }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ balance: 0, price: 0, name: "RELIANCE", quote: {} });
  const [activeSymbol, setActiveSymbol] = useState("NSE_EQ|INE002A01018");
  const [timeRange, setTimeRange] = useState("1d");
  const [portfolio, setPortfolio] = useState([]);
  const [portfolioSummary, setPortfolioSummary] = useState({ total_invested: 0, total_value: 0, total_pnl: 0 });
  const [history, setHistory] = useState([]);
  const [technicals, setTechnicals] = useState({ sma_20: 0, rsi_14: 50 });
  const [optionsChain, setOptionsChain] = useState([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [chartView, setChartView] = useState('candle');
  const [quantity, setQuantity] = useState("1");
  const [orderType, setOrderType] = useState('MARKET'); // MARKET, LIMIT, STOP_LOSS
  const [targetPrice, setTargetPrice] = useState("");
  const [watchlist, setWatchlist] = useState([]);
  const [orders, setOrders] = useState([]);
  const [currentTab, setCurrentTab] = useState('DASHBOARD');
  const [leaderboard, setLeaderboard] = useState([]);
  const [news, setNews] = useState([]);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [advancedTab, setAdvancedTab] = useState('STATS');
  const chartScrollRef = useRef(null);
  const mainScrollRef = useRef(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  const ranges = ["1d", "1w", "1m", "6m", "1y"];

  useEffect(() => { 
    fetchAllData(); 
    const interval = setInterval(refreshLiveNumbers, 10000);
    return () => clearInterval(interval);
  }, [activeSymbol, timeRange]);

  const refreshLiveNumbers = async () => {
    try {
      const connRes = await fetch(`${API_URL}/test-connection?user_id=${USER_ID}&symbol=${activeSymbol}`);
      const connData = await connRes.json();
      setData(prev => ({
        ...prev,
        balance: connData.user_balance !== undefined ? connData.user_balance : prev.balance,
        price: connData.live_price || prev.price,
        quote: connData.quote || prev.quote
      }));

      const portRes = await fetch(`${API_URL}/portfolio/${USER_ID}`);
      const portData = await portRes.json();
      if (portData.status === "success") {
        setPortfolio(portData.data || []);
        setPortfolioSummary(portData.summary || { total_invested: 0, total_value: 0, total_pnl: 0 });
      }
      
      const ordersRes = await fetch(`${API_URL}/orders/${USER_ID}`);
      const ordersData = await ordersRes.json();
      if (ordersData.status === "success") setOrders(ordersData.data || []);

      const leadRes = await fetch(`${API_URL}/leaderboard`);
      const leadData = await leadRes.json();
      if (leadData.status === "success") setLeaderboard(leadData.data || []);
    } catch (e) {}
  };

  const fetchAllData = async () => {
    setLoading(true);
    try {
      const connRes = await fetch(`${API_URL}/test-connection?user_id=${USER_ID}&symbol=${activeSymbol}`);
      const connData = await connRes.json();
      setData({
        balance: connData.user_balance || 0,
        price: connData.live_price || 0,
        name: connData.stock || "Stock",
        quote: connData.quote || {}
      });

      const portRes = await fetch(`${API_URL}/portfolio/${USER_ID}`);
      const portData = await portRes.json();
      if (portData.status === "success") {
        setPortfolio(portData.data || []);
        setPortfolioSummary(portData.summary || { total_invested: 0, total_value: 0, total_pnl: 0 });
      }

      const analyticsRes = await fetch(`${API_URL}/analytics/${activeSymbol}?range=${timeRange}`);
      const analyticsData = await analyticsRes.json();
      if (analyticsData.status === "success") {
        setHistory(analyticsData.history);
        if (analyticsData.technicals) setTechnicals(analyticsData.technicals);
      }

      const wlRes = await fetch(`${API_URL}/watchlist/${USER_ID}`);
      const wlData = await wlRes.json();
      if (wlData.status === "success") setWatchlist(wlData.data || []);

      const optRes = await fetch(`${API_URL}/options-chain/${activeSymbol}?ltp=${connData.live_price || 0}`);
      const optData = await optRes.json();
      if (optData.status === "success") setOptionsChain(optData.data || []);

      const newsRes = await fetch(`${API_URL}/news?q=${connData.stock || "Reliance"}`);
      const newsData = await newsRes.json();
      if (newsData.status === "success") setNews(newsData.data || []);

    } catch (error) {
      console.error("❌ Sync Error:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleWatchlist = async () => {
    setWatchlistLoading(true);
    try {
      const res = await fetch(`${API_URL}/watchlist/toggle?user_id=${USER_ID}&symbol=${activeSymbol}`, { method: 'POST' });
      const result = await res.json();
      if (result.status === "success") fetchAllData();
    } catch (e) { Alert.alert("Error", "Could not update watchlist"); }
    finally { setWatchlistLoading(false); }
  };

  const quickTrade = async (symbol, action, qty) => {
    try {
      const res = await fetch(`${API_URL}/${action}?user_id=${USER_ID}&symbol=${symbol}&quantity=${qty}`, { method: 'POST' });
      const result = await res.json();
      if (result.status === "success") {
        Alert.alert("Success", `${action.toUpperCase()} ${qty} shares of ${symbol.split('|')[0]}`);
        fetchAllData();
      } else {
        Alert.alert("Trade Failed", result.reason);
      }
    } catch (e) { Alert.alert("Error", "Server offline"); }
  };

  const handleTrade = async (action) => {
    const qty = parseInt(quantity);
    if (!qty || qty <= 0) {
      Alert.alert("Invalid Quantity", "Please enter a number greater than 0.");
      return;
    }

    try {
      if (orderType === 'MARKET') {
        const res = await fetch(`${API_URL}/${action}?user_id=${USER_ID}&symbol=${activeSymbol}&quantity=${qty}`, { method: 'POST' });
        const result = await res.json();
        if (result.status === "success") {
          Alert.alert("Order Executed", `${action.toUpperCase()} ${qty} shares at ₹${result.executed_at || result.sold_at}`);
          fetchAllData();
        } else {
          Alert.alert("Trade Failed", result.reason);
        }
      } else {
        const priceVal = parseFloat(targetPrice);
        if (!priceVal || priceVal <= 0) {
          Alert.alert("Invalid Price", "Please enter a valid target price.");
          return;
        }
        const res = await fetch(`${API_URL}/order/advanced?user_id=${USER_ID}&symbol=${activeSymbol}&quantity=${qty}&side=${action.toUpperCase()}&order_type=${orderType}&price=${priceVal}`, { method: 'POST' });
        const result = await res.json();
        if (result.status === "success") {
          Alert.alert("Order Placed", result.msg);
        } else {
          Alert.alert("Order Failed", result.detail || "Unknown error");
        }
      }
    } catch (e) { Alert.alert("Error", "Server offline"); }
  };

  const renderTechnicalChart = () => {
    if (!history || history.length === 0) return { component: null, width: screenWidth - 70, minPrice: 0, maxPrice: 0, midPrice: 0 };

    const chartWidth = Math.max(screenWidth - 70, history.length * 6);
    const minPrice = Math.min(...history.map(d => d.low)) * 0.999;
    const maxPrice = Math.max(...history.map(d => d.high)) * 1.001;
    const midPrice = (maxPrice + minPrice) / 2;
    const priceRange = maxPrice - minPrice;
    const candleWidth = chartWidth / history.length;
    const getY = (p) => CHART_HEIGHT - ((p - minPrice) / priceRange) * CHART_HEIGHT;

    let elements = [];

    if (chartView === 'line') {
      const pathData = history.map((d, i) => `${i === 0 ? 'M' : 'L'} ${i * candleWidth} ${getY(d.close)}`).join(' ');
      elements = <Path d={pathData} fill="none" stroke="#00FFA3" strokeWidth="2" />;
    } else {
      elements = history.map((d, i) => {
        const isUp = d.close >= d.open;
        const color = isUp ? '#00FFA3' : '#FF3366';
        const x = i * candleWidth;
        if (chartView === 'candle') {
          return (
            <React.Fragment key={i}>
              <Line x1={x + candleWidth / 2} y1={getY(d.high)} x2={x + candleWidth / 2} y2={getY(d.low)} stroke={color} strokeWidth="1" />
              <Rect x={x + 1} y={isUp ? getY(d.close) : getY(d.open)} width={Math.max(1, candleWidth - 2)} height={Math.max(2, Math.abs(getY(d.close) - getY(d.open)))} fill={color} />
            </React.Fragment>
          );
        } else {
          const h = ((d.close - minPrice) / priceRange) * (CHART_HEIGHT / 1.5);
          return <Rect key={i} x={x + 1} y={CHART_HEIGHT - h} width={Math.max(1, candleWidth - 2)} height={h} fill={color} opacity={0.8} />;
        }
      });
    }

    return { component: elements, width: chartWidth, minPrice, maxPrice, midPrice };
  };

  return (
    <View style={styles.webWrapper}>
      <View style={[styles.container, styles.webContainer]}>
        {/* GLOBAL HEADER */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900', letterSpacing: -1 }}>AURA<Text style={{ color: '#00FFA3' }}>TRADE</Text></Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 15 }}>
            <View style={styles.walletBadge}>
              <Wallet size={14} color="#00FFA3" />
              <Text style={styles.walletText}>₹{data.balance.toLocaleString()}</Text>
            </View>
            <TouchableOpacity onPress={onLogout} style={{ paddingHorizontal: 5 }}>
              <Text style={{ color: '#FF3366', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase' }}>LOGOUT</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.searchSection}>
          <View style={styles.searchBox}>
            <Search size={18} color="#555" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search Stocks..."
              placeholderTextColor="#444"
              value={searchQuery}
              onChangeText={async (t) => {
                setSearchQuery(t);
                if (t.length > 1) {
                  const r = await fetch(`${API_URL}/search?query=${t}`);
                  const res = await r.json();
                  setSearchResults(res.data);
                  setIsSearching(true);
                } else setIsSearching(false);
              }}
            />
          </View>
          {isSearching && (
            <View style={styles.dropdown}>
              {searchResults.map((item, idx) => (
                <TouchableOpacity key={idx} style={styles.dropItem} onPress={() => { setActiveSymbol(item.symbol); setIsSearching(false); setSearchQuery(""); }}>
                  <Text style={styles.dropText}>{item.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
        <View style={{ flexDirection: 'row', backgroundColor: '#111', borderRadius: 12, padding: 4, marginBottom: 15 }}>
         <TouchableOpacity onPress={() => setCurrentTab('DASHBOARD')} style={{ flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: currentTab === 'DASHBOARD' ? '#222' : 'transparent', borderRadius: 8 }}>
            <Text style={{ color: currentTab === 'DASHBOARD' ? '#00FFA3' : '#888', fontWeight: 'bold', fontSize: 12 }}>DASHBOARD</Text>
         </TouchableOpacity>
         <TouchableOpacity onPress={() => setCurrentTab('LEADERBOARD')} style={{ flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: currentTab === 'LEADERBOARD' ? '#222' : 'transparent', borderRadius: 8 }}>
            <Text style={{ color: currentTab === 'LEADERBOARD' ? '#00FFA3' : '#888', fontWeight: 'bold', fontSize: 12 }}>LEADERBOARD</Text>
         </TouchableOpacity>
         <TouchableOpacity onPress={() => setCurrentTab('LEARN')} style={{ flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: currentTab === 'LEARN' ? '#222' : 'transparent', borderRadius: 8 }}>
            <Text style={{ color: currentTab === 'LEARN' ? '#00FFA3' : '#888', fontWeight: 'bold', fontSize: 12 }}>LEARN</Text>
         </TouchableOpacity>
        </View>

        <ScrollView ref={mainScrollRef} showsVerticalScrollIndicator={false}>
          {currentTab === 'LEARN' ? (
             <View>
                <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, marginVertical: 20 }}>
                  <Text style={[styles.sectionTitle, { marginBottom: 0, fontSize: 24, textAlign: 'center' }]}>AuraTrade Academy</Text>
                  <BookOpen size={24} color="#00FFA3" />
                </View>
                {[
                  { term: "Market Order", desc: "A request to buy or sell a stock immediately at the best available current price. Guarantees execution but not the exact price." },
                  { term: "Limit Order", desc: "An order to buy or sell a stock at a specific price or better. It gives you control over the price, but may not execute if the stock never reaches that price." },
                  { term: "Stop-Loss", desc: "An order placed to automatically sell your shares if the price drops to a certain level. Used to limit your potential losses." },
                  { term: "Bullish", desc: "A positive outlook on a stock or the market. A bullish investor believes prices will go up." },
                  { term: "Bearish", desc: "A negative outlook. A bearish investor believes prices will go down." },
                  { term: "RSI (Relative Strength Index)", desc: "A technical indicator from 0 to 100. Over 70 suggests a stock is 'overbought' (might fall). Under 30 suggests it is 'oversold' (might rise)." },
                  { term: "SMA (Simple Moving Average)", desc: "The average price of a stock over a specific number of days. It smooths out daily price fluctuations to show the general trend." },
                  { term: "Market Depth", desc: "A list of all the open buy (Bid) and sell (Ask) orders for a stock. It shows the supply and demand at various price levels." },
                  { term: "Options Trading", desc: "Contracts that give you the right (but not obligation) to buy or sell a stock at a specific price before a certain date. High risk, high reward." }
                ].map((item, idx) => (
                    <View key={idx} style={[styles.holdCard, { marginBottom: 15 }]}>
                        <Text style={{ color: '#00FFA3', fontSize: 16, fontWeight: 'bold', marginBottom: 5 }}>{item.term}</Text>
                        <Text style={{ color: '#aaa', fontSize: 12, lineHeight: 18 }}>{item.desc}</Text>
                    </View>
                ))}
                <View style={{ height: 100 }} />
             </View>
          ) : currentTab === 'LEADERBOARD' ? (
             <View>
                <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, marginVertical: 20 }}>
                  <Text style={[styles.sectionTitle, { marginBottom: 0, fontSize: 24, textAlign: 'center' }]}>Top Traders</Text>
                  <Trophy size={24} color="#00FFA3" />
                </View>
                {leaderboard.map((l, i) => (
                    <View key={i} style={[styles.holdCard, { flexDirection: 'row', alignItems: 'center', backgroundColor: i === 0 ? 'rgba(0,255,163,0.1)' : '#111', borderColor: i === 0 ? '#00FFA3' : '#222' }]}>
                        <Text style={{ color: i === 0 ? '#00FFA3' : '#888', fontSize: 24, fontWeight: '900', marginRight: 15 }}>#{l.rank}</Text>
                        <View style={{ flex: 1 }}>
                            <Text style={{ color: '#fff', fontSize: 16, fontWeight: 'bold' }}>{l.user_id}</Text>
                            <Text style={{ color: '#888', fontSize: 10, textTransform: 'uppercase' }}>Paper Trader</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                            <Text style={{ color: l.realized_pnl >= 0 ? '#00FFA3' : '#FF3366', fontSize: 18, fontWeight: '900' }}>
                                {l.realized_pnl >= 0 ? '+' : ''}₹{l.realized_pnl.toLocaleString()}
                            </Text>
                            <Text style={{ color: '#555', fontSize: 10, fontWeight: 'bold' }}>REALIZED P&L</Text>
                        </View>
                    </View>
                ))}
                <View style={{ height: 100 }} />
             </View>
          ) : (
          <>
          <View style={styles.topRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <Text style={styles.stockTitle}>{data.name}</Text>
                <TouchableOpacity onPress={handleToggleWatchlist} style={{ paddingTop: 4 }}>
                  {watchlistLoading ? (
                    <ActivityIndicator size="small" color="#00FFA3" />
                  ) : (
                    <Star size={20} color={watchlist.some(w => w.symbol === activeSymbol) ? "#00FFA3" : "#555"} fill={watchlist.some(w => w.symbol === activeSymbol) ? "#00FFA3" : "transparent"} />
                  )}
                </TouchableOpacity>
              </View>
              <Text style={styles.stockPrice}>₹{data.price.toLocaleString()}</Text>
            </View>
          </View>

          <View style={styles.controlsRow}>
            <View style={styles.rangeContainer}>
              {ranges.map(r => (
                <TouchableOpacity key={r} onPress={() => setTimeRange(r)} style={[styles.rangeBtn, timeRange === r && styles.rangeBtnActive]}>
                  <Text style={[styles.rangeBtnText, timeRange === r && styles.rangeBtnTextActive]}>{r}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.toggleGroup}>
              {['candle', 'line', 'bar'].map(v => (
                <TouchableOpacity key={v} onPress={() => setChartView(v)} style={[styles.tBtn, chartView === v && styles.tBtnA]}>
                  {v === 'candle' ? <BarChart3 size={16} color={chartView === v ? "#000" : "#555"} /> : v === 'line' ? <LineIcon size={16} color={chartView === v ? "#000" : "#555"} /> : <Layers size={16} color={chartView === v ? "#000" : "#555"} />}
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.chartWrapper}>
            {loading ? <ActivityIndicator color="#00FFA3" style={{ height: CHART_HEIGHT }} /> : (() => {
              const chartData = renderTechnicalChart();
              return (
                <View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <View style={{ flexDirection: 'row', gap: 15 }}>
                      <Text style={{ color: '#00FFA3', fontSize: 10, fontWeight: 'bold' }}>RSI: {technicals.rsi_14}</Text>
                      <Text style={{ color: '#00FFA3', fontSize: 10, fontWeight: 'bold' }}>SMA(20): ₹{technicals.sma_20}</Text>
                    </View>
                    {technicals.trend && (
                      <View style={{ backgroundColor: technicals.trend === 'BULLISH' ? 'rgba(0,255,163,0.1)' : technicals.trend === 'BEARISH' ? 'rgba(255,51,102,0.1)' : 'rgba(255,255,255,0.1)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: technicals.trend === 'BULLISH' ? 'rgba(0,255,163,0.3)' : technicals.trend === 'BEARISH' ? 'rgba(255,51,102,0.3)' : 'rgba(255,255,255,0.2)' }}>
                        <Text style={{ color: technicals.trend === 'BULLISH' ? '#00FFA3' : technicals.trend === 'BEARISH' ? '#FF3366' : '#aaa', fontSize: 9, fontWeight: '900', letterSpacing: 1 }}>{technicals.trend}</Text>
                      </View>
                    )}
                  </View>
                  <View style={{ flexDirection: 'row' }}>
                    <ScrollView
                      ref={chartScrollRef}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={{ width: screenWidth - 110 }}
                      onContentSizeChange={() => chartScrollRef.current?.scrollToEnd({ animated: false })}
                    >
                      <View>
                        <Svg width={chartData.width} height={CHART_HEIGHT}>
                          {[0, 1, 2, 3].map(g => <Line key={g} x1="0" y1={(CHART_HEIGHT / 3) * g} x2={chartData.width} y2={(CHART_HEIGHT / 3) * g} stroke="#111" strokeWidth="1" />)}
                          {chartData.component}
                        </Svg>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: chartData.width, marginTop: 10 }}>
                          {history.filter((_, i) => i % Math.max(1, Math.floor(history.length / 4)) === 0).map((h, i) => (
                            <Text key={i} style={styles.timeLabel}>{h.time}</Text>
                          ))}
                        </View>
                      </View>
                    </ScrollView>
                    <View style={styles.yAxis}>
                      <Text style={styles.axisT}>₹{chartData.maxPrice?.toFixed(0)}</Text>
                      <Text style={styles.axisT}>₹{chartData.midPrice?.toFixed(0)}</Text>
                      <Text style={styles.axisT}>₹{chartData.minPrice?.toFixed(0)}</Text>
                    </View>
                  </View>
                </View>
              );
            })()}
          </View>

          <TouchableOpacity onPress={() => setShowAdvanced(true)} style={{ backgroundColor: '#111', padding: 12, borderRadius: 12, alignItems: 'center', marginBottom: 15, borderWidth: 1, borderColor: '#222', flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
            <Activity size={16} color="#00FFA3" />
            <Text style={{ color: '#00FFA3', fontWeight: 'bold', fontSize: 12 }}>View Advanced Details</Text>
          </TouchableOpacity>

          <View style={styles.tradeCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 15 }}>
              <Text style={[styles.cardLabel, { marginBottom: 0 }]}><ShoppingCart size={12} color="#00FFA3" /> ORDER EXECUTION</Text>
              <TouchableOpacity onPress={() => Alert.alert("Order Types", "Market: Buy/Sell immediately at best price.\n\nLimit: Set an exact target price to Buy/Sell.\n\nStop Loss: Sell automatically if price drops below target to prevent losses.")}>
                <Info size={14} color="#888" />
              </TouchableOpacity>
            </View>
            <View style={styles.orderTypeTabs}>
              {['MARKET', 'LIMIT', 'STOP_LOSS'].map((type) => (
                <TouchableOpacity
                  key={type}
                  style={[styles.orderTypeBtn, orderType === type && styles.orderTypeBtnActive]}
                  onPress={() => setOrderType(type)}
                >
                  <Text style={[styles.orderTypeTxt, orderType === type && styles.orderTypeTxtActive]}>
                    {type.replace('_', ' ')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.inputRow}>
              <View style={styles.qtyBox}>
                <Text style={styles.qtyLabel}>QUANTITY</Text>
                <TextInput style={styles.qtyInput} keyboardType="numeric" value={quantity} onChangeText={setQuantity} />
              </View>
              {orderType !== 'MARKET' ? (
                <View style={styles.qtyBox}>
                  <Text style={styles.qtyLabel}>TARGET PRICE</Text>
                  <TextInput style={styles.qtyInput} keyboardType="numeric" value={targetPrice} onChangeText={setTargetPrice} placeholder={data.price.toString()} placeholderTextColor="#555" />
                </View>
              ) : (
                <View style={styles.totalBox}>
                  <Text style={styles.qtyLabel}>EST. COST</Text>
                  <Text style={styles.totalVal}>₹{(parseFloat(quantity || 0) * data.price).toLocaleString()}</Text>
                </View>
              )}
            </View>
            <View style={styles.btnRow}>
              <TouchableOpacity style={[styles.tradeBtn, styles.buy]} onPress={() => handleTrade('buy')}><Text style={styles.buyT}>BUY</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.tradeBtn, styles.sell]} onPress={() => handleTrade('sell')}><Text style={styles.sellT}>SELL</Text></TouchableOpacity>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Account Summary</Text>
          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View>
                <Text style={styles.summaryLabel}>Portfolio Value</Text>
                <Text style={styles.summaryValue}>₹{(portfolioSummary.total_value || 0).toLocaleString()}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.summaryLabel}>Total P&L</Text>
                <Text style={[styles.summaryPnL, { color: (portfolioSummary.total_pnl || 0) >= 0 ? '#00FFA3' : '#FF3366' }]}>
                  {(portfolioSummary.total_pnl || 0) >= 0 ? '+' : ''}{(portfolioSummary.total_pnl || 0).toLocaleString()}
                </Text>
              </View>
            </View>
            <View style={[styles.summaryRow, { marginTop: 15, paddingTop: 15, borderTopWidth: 1, borderColor: '#222' }]}>
              <View>
                <Text style={styles.summaryLabel}>Realized P&L</Text>
                <Text style={[styles.summarySubValue, { color: (portfolioSummary.realized_pnl || 0) >= 0 ? '#00FFA3' : '#FF3366' }]}>
                  {(portfolioSummary.realized_pnl || 0) >= 0 ? '+' : ''}{(portfolioSummary.realized_pnl || 0).toLocaleString()}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.summaryLabel}>Unrealized P&L</Text>
                <Text style={[styles.summarySubValue, { color: (portfolioSummary.unrealized_pnl || 0) >= 0 ? '#00FFA3' : '#FF3366' }]}>
                  {(portfolioSummary.unrealized_pnl || 0) >= 0 ? '+' : ''}{(portfolioSummary.unrealized_pnl || 0).toLocaleString()}
                </Text>
              </View>
            </View>
          </View>

          {watchlist.length > 0 && (
            <View>
              <Text style={styles.sectionTitle}>Watchlist</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 20 }}>
                {watchlist.map((item, idx) => (
                  <TouchableOpacity key={idx} style={styles.watchCard} onPress={() => setActiveSymbol(item.symbol)}>
                    <Text style={styles.watchSymbol}>{item.name.substring(0, 12)}</Text>
                    <Text style={styles.watchPrice}>₹{item.live_price}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          <Text style={styles.sectionTitle}>Your Holdings</Text>
          {portfolio.length > 0 && (
            <View style={{ backgroundColor: '#111', padding: 15, borderRadius: 16, marginBottom: 20, borderWidth: 1, borderColor: '#222' }}>
              <Text style={{ color: '#888', fontSize: 10, fontWeight: 'bold', marginBottom: 10, letterSpacing: 1 }}>PORTFOLIO ALLOCATION</Text>
              <View style={{ height: 8, borderRadius: 4, flexDirection: 'row', overflow: 'hidden', backgroundColor: '#222' }}>
                 {portfolio.map((item, idx) => (
                   <View key={idx} style={{ width: `${( (item.current_price * item.qty) / (portfolioSummary.total_value || 1) ) * 100}%`, backgroundColor: `hsl(${idx * 60 + 150}, 100%, 50%)` }} />
                 ))}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 15, gap: 15 }}>
                 {portfolio.map((item, idx) => (
                   <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: `hsl(${idx * 60 + 150}, 100%, 50%)` }} />
                      <Text style={{ color: '#fff', fontSize: 10, fontWeight: 'bold' }}>{item.name.substring(0,8)}</Text>
                      <Text style={{ color: '#888', fontSize: 10 }}>{(((item.current_price * item.qty) / (portfolioSummary.total_value || 1)) * 100).toFixed(0)}%</Text>
                   </View>
                 ))}
              </View>
            </View>
          )}
          {portfolio.length === 0 ? (
            <View style={styles.emptyCard}><Text style={styles.emptyText}>No active holdings</Text></View>
          ) : (
            portfolio.map((item, idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.holdCard}
                onLongPress={() => {
                  setActiveSymbol(item.symbol);
                  mainScrollRef.current?.scrollTo({ y: 0, animated: true });
                }}
                onPress={() => {
                  Alert.alert(
                    `Trade ${item.name}`,
                    `LTP: ₹${item.current_price}\nYou own: ${item.qty} shares`,
                    [
                      { text: "Cancel", style: "cancel" },
                      { text: "Quick Buy (+1)", onPress: () => quickTrade(item.symbol, 'buy', 1) },
                      { text: `Sell All (${item.qty})`, onPress: () => quickTrade(item.symbol, 'sell', item.qty) }
                    ]
                  );
                }}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.holdSymbol} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.holdSub}>{item.qty} Shares @ ₹{item.avg_price.toFixed(2)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.pnlText, { color: item.pnl >= 0 ? '#00FFA3' : '#FF3366' }]}>
                      {item.pnl >= 0 ? '+' : ''}{item.pnl.toLocaleString()}
                    </Text>
                    <Text style={styles.currPrice}>LTP: ₹{item.current_price}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))
          )}

        {orders.filter(o => o.status === "PENDING").length > 0 && (
          <View style={{ marginTop: 20 }}>
            <Text style={styles.sectionTitle}>Pending Orders</Text>
            {orders.filter(o => o.status === "PENDING").map((item, idx) => (
              <View key={idx} style={styles.holdCard}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                      <Text style={styles.holdSymbol} numberOfLines={1}>{item.stock_name}</Text>
                      <Text style={[styles.holdSub, { color: item.side === 'BUY' ? '#00FFA3' : '#FF3366', fontWeight: 'bold' }]}>{item.type} {item.side}</Text>
                      <Text style={styles.holdSub}>{item.quantity} Shares @ target ₹{item.price}</Text>
                  </View>
                  <TouchableOpacity onPress={() => cancelOrder(item.id)} style={{ backgroundColor: '#222', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: '#333' }}>
                    <Text style={{ color: '#FF3366', fontWeight: '900', fontSize: 10 }}>CANCEL</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}

          <View style={{ height: 100 }} />
          </>
          )}
        </ScrollView>

        <Modal visible={showAdvanced} animationType={Platform.OS === 'web' ? 'fade' : 'slide'} transparent={Platform.OS === 'web'} presentationStyle={Platform.OS === 'web' ? 'overFullScreen' : 'pageSheet'}>
          <View style={{ flex: 1, backgroundColor: Platform.OS === 'web' ? 'rgba(0,0,0,0.8)' : '#050505', justifyContent: 'center', alignItems: 'center', padding: Platform.OS === 'web' ? 20 : 0 }}>
            <View style={{ width: '100%', maxWidth: 800, height: Platform.OS === 'web' ? '90%' : '100%', backgroundColor: '#050505', padding: 20, borderRadius: Platform.OS === 'web' ? 24 : 0 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <Text style={{ color: '#fff', fontSize: 20, fontWeight: 'bold' }}>{data.name} Details</Text>
                <TouchableOpacity onPress={() => setShowAdvanced(false)}><Text style={{ color: '#FF3366', fontWeight: 'bold' }}>Close</Text></TouchableOpacity>
              </View>
              
              <View style={{ flexDirection: 'row', backgroundColor: '#111', borderRadius: 12, padding: 4, marginBottom: 15 }}>
               <TouchableOpacity onPress={() => setAdvancedTab('STATS')} style={{ flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: advancedTab === 'STATS' ? '#222' : 'transparent', borderRadius: 8 }}>
                  <Text style={{ color: advancedTab === 'STATS' ? '#00FFA3' : '#888', fontWeight: 'bold', fontSize: 12 }}>Statistical Data</Text>
               </TouchableOpacity>
               <TouchableOpacity onPress={() => setAdvancedTab('NEWS')} style={{ flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: advancedTab === 'NEWS' ? '#222' : 'transparent', borderRadius: 8 }}>
                  <Text style={{ color: advancedTab === 'NEWS' ? '#00FFA3' : '#888', fontWeight: 'bold', fontSize: 12 }}>Live News</Text>
               </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                {advancedTab === 'STATS' ? (
                  <>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 15, gap: 8 }}>
                      <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Key Statistics</Text>
                    </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 20 }}>
                  {[
                    { label: 'Open', val: data.quote.ohlc?.open },
                    { label: 'High', val: data.quote.ohlc?.high },
                    { label: 'Low', val: data.quote.ohlc?.low },
                    { label: 'Volume', val: data.quote.volume, info: "Total number of shares traded during the current day." },
                    { label: '52W High', val: data.quote['52_week_high'], info: "Highest price traded over the past year." },
                    { label: '52W Low', val: data.quote['52_week_low'], info: "Lowest price traded over the past year." }
                  ].map((s, i) => (
                    <View key={i} style={{ width: '48%', backgroundColor: '#111', padding: 15, borderRadius: 12, marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <Text style={{ color: '#555', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase' }}>{s.label}</Text>
                        {s.info && (
                          <TouchableOpacity onPress={() => Alert.alert(s.label, s.info)}>
                            <Info size={10} color="#888" />
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={{ color: '#fff', fontSize: 14, fontWeight: 'bold', marginTop: 5 }}>{s.val ? s.val.toLocaleString() : 'N/A'}</Text>
                    </View>
                  ))}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 15, gap: 8 }}>
                  <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Market Depth (Order Book)</Text>
                  <TouchableOpacity onPress={() => Alert.alert("Market Depth", "Shows real-time supply and demand. Bids are waiting buyers, Asks are waiting sellers. The bar below shows the ratio of total buyers to total sellers.")}>
                    <Info size={14} color="#00FFA3" />
                  </TouchableOpacity>
                </View>

                {/* Buyer / Seller Ratio Bar */}
                {(() => {
                  const totalBids = (data.quote.depth?.buy || []).reduce((acc, b) => acc + (b.quantity || 0), 0);
                  const totalAsks = (data.quote.depth?.sell || []).reduce((acc, s) => acc + (s.quantity || 0), 0);
                  const totalOrders = totalBids + totalAsks;
                  const buyPct = totalOrders > 0 ? (totalBids / totalOrders) * 100 : 50;
                  const sellPct = totalOrders > 0 ? (totalAsks / totalOrders) * 100 : 50;
                  return (
                    <View style={{ marginBottom: 15 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                        <Text style={{ color: '#00FFA3', fontSize: 10, fontWeight: 'bold' }}>{buyPct.toFixed(0)}% BUYERS</Text>
                        <Text style={{ color: '#FF3366', fontSize: 10, fontWeight: 'bold' }}>{sellPct.toFixed(0)}% SELLERS</Text>
                      </View>
                      <View style={{ height: 6, borderRadius: 3, flexDirection: 'row', overflow: 'hidden' }}>
                        <View style={{ width: `${buyPct}%`, backgroundColor: '#00FFA3' }} />
                        <View style={{ width: `${sellPct}%`, backgroundColor: '#FF3366' }} />
                      </View>
                    </View>
                  );
                })()}

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#111', borderRadius: 12, padding: 15, marginBottom: 20 }}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={{ color: '#00FFA3', fontSize: 10, fontWeight: 'bold', marginBottom: 10 }}>BIDS (BUY)</Text>
                    {(data.quote.depth?.buy || []).slice(0, 5).map((b, i) => (
                      <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                        <Text style={{ color: '#aaa', fontSize: 11 }}>{b.quantity}</Text>
                        <Text style={{ color: '#00FFA3', fontSize: 11, fontWeight: 'bold' }}>₹{b.price}</Text>
                      </View>
                    ))}
                  </View>
                  <View style={{ width: 1, backgroundColor: '#333' }} />
                  <View style={{ flex: 1, paddingLeft: 10 }}>
                    <Text style={{ color: '#FF3366', fontSize: 10, fontWeight: 'bold', marginBottom: 10, textAlign: 'right' }}>ASKS (SELL)</Text>
                    {(data.quote.depth?.sell || []).slice(0, 5).map((s, i) => (
                      <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                        <Text style={{ color: '#FF3366', fontSize: 11, fontWeight: 'bold' }}>₹{s.price}</Text>
                        <Text style={{ color: '#aaa', fontSize: 11 }}>{s.quantity}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 15, gap: 8 }}>
                  <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Options Chain</Text>
                  <TouchableOpacity onPress={() => Alert.alert("Options Chain", "A list of available options contracts. Calls are bets the price will go up. Puts are bets the price will go down.")}>
                    <Info size={14} color="#00FFA3" />
                  </TouchableOpacity>
                </View>
                <View style={{ backgroundColor: '#111', borderRadius: 12, padding: 15, marginBottom: 40 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: '#333', paddingBottom: 10, marginBottom: 10, alignItems: 'center' }}>
                    <Text style={{ color: '#888', fontSize: 9, flex: 1 }}>CALLS</Text>
                    <TouchableOpacity style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4 }} onPress={() => Alert.alert("Strike Price", "The set price at which the contract can be executed.")}>
                      <Text style={{ color: '#fff', fontSize: 9, fontWeight: 'bold' }}>STRIKE</Text>
                      <Info size={9} color="#888" />
                    </TouchableOpacity>
                    <Text style={{ color: '#888', fontSize: 9, flex: 1, textAlign: 'right' }}>PUTS</Text>
                  </View>
                  {optionsChain.map((o, i) => (
                    <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
                      <Text style={{ color: '#00FFA3', fontSize: 11, flex: 1 }}>₹{o.call_ltp}</Text>
                      <Text style={{ color: '#fff', fontSize: 11, flex: 1, textAlign: 'center', fontWeight: 'bold' }}>{o.strike}</Text>
                      <Text style={{ color: '#FF3366', fontSize: 11, flex: 1, textAlign: 'right' }}>₹{o.put_ltp}</Text>
                    </View>
                  ))}
                </View>
                  </>
                ) : (
                  <View style={{ marginBottom: 40 }}>
                    {news.length === 0 ? (
                      <View style={styles.emptyCard}><Text style={styles.emptyText}>No recent news for {data.name}</Text></View>
                    ) : (
                      news.map((item, idx) => (
                        <TouchableOpacity key={idx} style={[styles.holdCard, { marginBottom: 10, paddingVertical: 12 }]} onPress={() => Platform.OS === 'web' ? window.open(item.link, '_blank') : Alert.alert("News", "Opening article...")}>
                          <Text style={{ color: '#fff', fontSize: 13, fontWeight: 'bold', marginBottom: 5 }}>{item.title}</Text>
                          <Text style={{ color: '#888', fontSize: 10 }}>{new Date(item.pubDate).toLocaleString()}</Text>
                        </TouchableOpacity>
                      ))
                    )}
                  </View>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000', paddingHorizontal: 20, paddingTop: 50 },
  searchSection: { zIndex: 100, marginBottom: 10 },
  searchBox: { flexDirection: 'row', backgroundColor: '#111', borderRadius: 15, paddingHorizontal: 15, alignItems: 'center', height: 48 },
  searchInput: { color: '#fff', marginLeft: 10, flex: 1, fontWeight: '600' },
  dropdown: { backgroundColor: '#111', borderRadius: 15, marginTop: 5, padding: 10, position: 'absolute', top: 50, width: '100%', zIndex: 200 },
  dropItem: { paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: '#222' },
  dropText: { color: '#fff', fontWeight: 'bold' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginVertical: 20 },
  stockTitle: { color: '#fff', fontSize: 26, fontWeight: '900' },
  stockPrice: { color: '#00FFA3', fontSize: 32, fontWeight: '900' },
  walletBadge: { flexDirection: 'row', backgroundColor: '#111', padding: 8, borderRadius: 12, alignItems: 'center' },
  walletText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  controlsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  rangeContainer: { flexDirection: 'row', gap: 5 },
  rangeBtn: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8 },
  rangeBtnActive: { backgroundColor: '#222' },
  rangeBtnText: { color: '#444', fontWeight: '800', fontSize: 11 },
  rangeBtnTextActive: { color: '#00FFA3' },
  toggleGroup: { flexDirection: 'row', backgroundColor: '#111', borderRadius: 10, padding: 3 },
  tBtn: { padding: 8, borderRadius: 8 },
  tBtnA: { backgroundColor: '#00FFA3' },
  chartWrapper: { backgroundColor: '#050505', borderRadius: 25, padding: 15, marginBottom: 15, borderWidth: 1, borderColor: '#111' },
  chartLabel: { color: '#333', fontSize: 10, fontWeight: '900', marginBottom: 15 },
  yAxis: { width: 45, justifyContent: 'space-between', paddingVertical: 5, alignItems: 'flex-end', marginLeft: 5 },
  axisT: { color: '#666', fontSize: 9, fontWeight: 'bold' },
  xAxis: { flexDirection: 'row', justifyContent: 'space-between', width: screenWidth - 70, marginTop: 10 },
  timeLabel: { color: '#444', fontSize: 10, fontWeight: '800' },
  tradeCard: { backgroundColor: '#0A0A0A', padding: 20, borderRadius: 24, marginBottom: 20, borderWidth: 1, borderColor: '#111' },
  cardLabel: { color: '#333', fontSize: 10, fontWeight: '900', marginBottom: 15 },
  inputRow: { flexDirection: 'row', gap: 15, marginBottom: 20 },
  qtyBox: { flex: 1, backgroundColor: '#111', padding: 10, borderRadius: 12 },
  qtyLabel: { color: '#444', fontSize: 9, fontWeight: '900', marginBottom: 5 },
  qtyInput: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  totalBox: { flex: 1, justifyContent: 'center' },
  totalVal: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  btnRow: { flexDirection: 'row', gap: 10 },
  tradeBtn: { flex: 1, height: 50, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
  buy: { backgroundColor: '#00FFA3' },
  sell: { backgroundColor: '#111', borderWidth: 1, borderColor: '#FF3366' },
  buyT: { color: '#000', fontWeight: '900', fontSize: 16 },
  sellT: { color: '#FF3366', fontWeight: '900', fontSize: 16 },
  orderTypeTabs: { flexDirection: 'row', backgroundColor: '#111', borderRadius: 10, padding: 4, marginBottom: 20 },
  orderTypeBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  orderTypeBtnActive: { backgroundColor: '#222' },
  orderTypeTxt: { color: '#555', fontSize: 10, fontWeight: '900' },
  orderTypeTxtActive: { color: '#fff' },
  summaryCard: { backgroundColor: '#111', borderRadius: 24, padding: 20, marginBottom: 20, borderWidth: 1, borderColor: '#222' },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { color: '#555', fontSize: 10, fontWeight: '900', textTransform: 'uppercase' },
  summaryValue: { color: '#fff', fontSize: 24, fontWeight: '900', marginTop: 4 },
  summarySubValue: { color: '#fff', fontSize: 14, fontWeight: '800', marginTop: 4 },
  summaryPnL: { fontSize: 24, fontWeight: '900', marginTop: 4 },
  sectionTitle: { color: '#fff', fontSize: 12, fontWeight: '900', marginBottom: 15, textTransform: 'uppercase', letterSpacing: 1 },
  watchCard: { backgroundColor: '#111', padding: 15, borderRadius: 16, marginRight: 10, minWidth: 120, borderWidth: 1, borderColor: '#222' },
  watchSymbol: { color: '#aaa', fontSize: 12, fontWeight: '800', marginBottom: 5 },
  watchPrice: { color: '#00FFA3', fontSize: 16, fontWeight: 'bold' },
  holdCard: { backgroundColor: '#0A0A0A', padding: 20, borderRadius: 24, marginBottom: 10, borderWidth: 1, borderColor: '#111' },
  holdSymbol: { color: '#fff', fontWeight: '900', fontSize: 16 },
  holdSub: { color: '#444', fontSize: 11, marginTop: 4 },
  pnlText: { fontSize: 16, fontWeight: '900' },
  currPrice: { color: '#444', fontSize: 10, marginTop: 4 },
  emptyCard: { padding: 30, alignItems: 'center', borderRadius: 24, borderWidth: 1, borderColor: '#111', borderStyle: 'dashed' },
  emptyText: { color: '#444', fontWeight: 'bold' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  authContainer: { flex: 1, backgroundColor: '#000', padding: 20 },
  authTitle: { color: '#fff', fontSize: 40, fontWeight: '900', textAlign: 'center', letterSpacing: -2 },
  authSub: { color: '#888', fontSize: 14, fontWeight: 'bold', textAlign: 'center', marginBottom: 40, textTransform: 'uppercase', letterSpacing: 2 },
  authCard: { backgroundColor: '#111', padding: 25, borderRadius: 24, borderWidth: 1, borderColor: '#222' },
  authInput: { backgroundColor: '#050505', color: '#fff', padding: 15, borderRadius: 12, marginBottom: 15, borderWidth: 1, borderColor: '#333', fontSize: 16 },
  authBtn: { backgroundColor: '#00FFA3', padding: 15, borderRadius: 12, alignItems: 'center', marginTop: 10 },
  authBtnText: { color: '#000', fontWeight: '900', fontSize: 16 },
  webWrapper: { flex: 1, backgroundColor: '#0A0A0A', justifyContent: 'center', alignItems: 'center' },
  webContainer: { width: '100%', maxWidth: 800, backgroundColor: '#000', flex: 1, overflow: 'hidden' }
});