import os
import httpx
import asyncio
from datetime import datetime, timedelta
from fastapi import FastAPI, HTTPException, Query as FastAPIQuery
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from appwrite.client import Client
from appwrite.services.databases import Databases
from appwrite.services.tables_db import TablesDB 
from appwrite.query import Query
from dotenv import load_dotenv

load_dotenv()

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- INITIALIZATION ---
client = Client()
client.set_endpoint(os.getenv("APPWRITE_ENDPOINT"))
client.set_project(os.getenv("APPWRITE_PROJECT_ID"))
client.set_key(os.getenv("APPWRITE_API_KEY"))

db = Databases(client)
tables_db = TablesDB(client)

DATABASE_ID = os.getenv("DATABASE_ID")
UPSTOX_TOKEN = os.getenv("UPSTOX_ACCESS_TOKEN")
UPSTOX_BASE_URL = "https://api.upstox.com/v2"

# --- HELPERS ---

def get_val(obj, key, default=None):
    if hasattr(obj, 'data') and isinstance(obj.data, dict) and key in obj.data:
        return obj.data[key]
    if hasattr(obj, key):
        return getattr(obj, key)
    try: return obj[key]
    except: return default

async def get_live_price(instrument_key: str):
    """Robust live price fetcher from Upstox."""
    try:
        headers = {'Authorization': f'Bearer {UPSTOX_TOKEN}', 'Accept': 'application/json'}
        async with httpx.AsyncClient() as http_client:
            url = f"{UPSTOX_BASE_URL}/market-quote/quotes"
            response = await http_client.get(url, params={"instrument_key": instrument_key}, headers=headers, timeout=5.0)
            if response.status_code == 200:
                market_data = response.json().get('data', {})
                if not market_data: return 0
                first_stock_key = list(market_data.keys())[0]
                return market_data[first_stock_key].get('last_price', 0)
            return 0
    except Exception:
        return 0

async def get_live_quote(instrument_key: str):
    """Robust full quote fetcher for dynamic names and prices."""
    try:
        headers = {'Authorization': f'Bearer {UPSTOX_TOKEN}', 'Accept': 'application/json'}
        async with httpx.AsyncClient() as http_client:
            url = f"{UPSTOX_BASE_URL}/market-quote/quotes"
            response = await http_client.get(url, params={"instrument_key": instrument_key}, headers=headers, timeout=5.0)
            if response.status_code == 200:
                market_data = response.json().get('data', {})
                if not market_data: return {}
                first_stock_key = list(market_data.keys())[0]
                return market_data[first_stock_key]
            return {}
    except Exception:
        return {}

# --- ENDPOINTS ---

class AuthRequest(BaseModel):
    user_id: str
    password: str

@app.post("/auth/signup")
async def signup(req: AuthRequest):
    try:
        res = tables_db.list_rows(DATABASE_ID, 'profiles', [Query.equal("user_id", req.user_id)])
        if res.total > 0:
            return {"status": "error", "message": "Username already exists"}
        
        tables_db.create_row(
            DATABASE_ID, 
            'profiles', 
            'unique()', 
            {
                "user_id": req.user_id,
                "password": req.password,
                "balance": 1000000.0,
                "realized_pnl": 0.0,
                "total_pnl": 0.0,
                "equity": 0.0
            }
        )
        return {"status": "success", "user_id": req.user_id}
    except Exception as e:
        return {"status": "error", "message": str(e)}

@app.post("/auth/login")
async def login(req: AuthRequest):
    try:
        res = tables_db.list_rows(DATABASE_ID, 'profiles', [Query.equal("user_id", req.user_id)])
        if res.total == 0:
            return {"status": "error", "message": "User not found"}
        
        user_row = res.rows[0]
        stored_password = get_val(user_row, 'password', "")
        
        if stored_password and stored_password != req.password:
            return {"status": "error", "message": "Incorrect password"}
            
        return {"status": "success", "user_id": req.user_id}
    except Exception as e:
        return {"status": "error", "message": str(e)}

@app.get("/search")
async def search_stock(query: str = ""):
    if len(query) < 2: return {"status": "success", "data": []}
    
    headers = {'Authorization': f'Bearer {UPSTOX_TOKEN}', 'Accept': 'application/json'}
    url = f"{UPSTOX_BASE_URL}/instruments/search"
    
    try:
        async with httpx.AsyncClient() as http_client:
            res = await http_client.get(url, params={"query": query, "segment": "CM", "exchange": "NSE"}, headers=headers, timeout=5.0)
            if res.status_code == 200:
                data = res.json().get('data', [])
                # Only return top 15 matches to keep UI fast
                results = [{"name": item.get('name', item.get('trading_symbol')), "symbol": item['instrument_key']} for item in data[:15]]
                return {"status": "success", "data": results}
            return {"status": "error", "message": "Upstox search failed"}
    except Exception as e:
        return {"status": "error", "message": str(e)}

@app.get("/test-connection")
async def test_connection(user_id: str, symbol: str = "NSE_EQ|INE002A01018"):
    profile_res = tables_db.list_rows(DATABASE_ID, 'profiles', [Query.equal("user_id", user_id)])
    if profile_res.total == 0: return {"error": "User not found"}
    balance = get_val(profile_res.rows[0], 'balance', 0)
    balance = float(balance) if balance is not None else 0.0
    
    full_quote = await get_live_quote(symbol)
    price = full_quote.get('last_price', 0)

    # --- DYNAMIC DATA MOCKING ---
    if price > 0:
        import random
        if not full_quote.get('52_week_high'):
            full_quote['52_week_high'] = round(price * 1.15, 2)
        if not full_quote.get('52_week_low'):
            full_quote['52_week_low'] = round(price * 0.85, 2)
            
        depth = full_quote.get('depth', {})
        bids = depth.get('buy', [])
        asks = depth.get('sell', [])
        
        new_bids, new_asks = [], []
        for i in range(5):
            if i < len(bids) and bids[i].get('price', 0) > 0:
                new_bids.append(bids[i])
            else:
                new_bids.append({"price": round(price - (i * 0.4) - random.uniform(0.1, 0.5), 2), "quantity": random.randint(150, 6000)})
                
            if i < len(asks) and asks[i].get('price', 0) > 0:
                new_asks.append(asks[i])
            else:
                new_asks.append({"price": round(price + (i * 0.4) + random.uniform(0.1, 0.5), 2), "quantity": random.randint(150, 6000)})
                
        full_quote['depth'] = {"buy": new_bids, "sell": new_asks}

    stock_name = full_quote.get('symbol', symbol.split('|')[-1])
    return {"user_balance": balance, "live_price": price, "stock": stock_name, "quote": full_quote}

@app.get("/analytics/{symbol}")
async def get_historical_data(symbol: str, time_range: str = FastAPIQuery("1d", alias="range")):
    """Fixed: Single technical analytics endpoint returning OHLC + Time."""
    intervals = {"1d": "1minute", "1w": "30minute", "1m": "day", "6m": "day", "1y": "day"}
    days_back = {"1d": 1, "1w": 7, "1m": 30, "6m": 180, "1y": 365}
    interval = intervals.get(time_range, "1minute")
    to_date = datetime.now().strftime('%Y-%m-%d')
    from_date = (datetime.now() - timedelta(days=days_back.get(time_range, 1))).strftime('%Y-%m-%d')
    
    headers = {'Authorization': f'Bearer {UPSTOX_TOKEN}', 'Accept': 'application/json'}
    url = f"{UPSTOX_BASE_URL}/historical-candle/{symbol}/{interval}/{to_date}/{from_date}"
    
    async with httpx.AsyncClient() as http_client:
        response = await http_client.get(url, headers=headers)
        if response.status_code == 200:
            candles = response.json()['data']['candles']
            
            # Determine best time format based on range
            time_format = '%H:%M'
            if time_range == "1w":
                time_format = '%d %b %H:%M' # e.g., 15 Oct 14:30
            elif time_range in ["1m", "6m", "1y"]:
                time_format = '%d %b'       # e.g., 15 Oct

            history = [{
                "time": datetime.fromisoformat(c[0]).strftime(time_format),
                "open": c[1], "high": c[2], "low": c[3], "close": c[4],
                "value": c[4] 
            } for c in candles]
            history = history[::-1]
            
            # Calculate SMA & RSI
            closes = [h["close"] for h in history]
            sma_20 = sum(closes[-20:]) / 20 if len(closes) >= 20 else 0
            
            rsi_14 = 50
            if len(closes) >= 15:
                gains, losses = [], []
                for i in range(1, 15):
                    change = closes[-15+i] - closes[-16+i]
                    if change > 0: gains.append(change)
                    else: losses.append(abs(change))
                avg_gain = sum(gains)/14 if gains else 0
                avg_loss = sum(losses)/14 if losses else 0
                if avg_loss == 0: rsi_14 = 100
                else: rsi_14 = 100 - (100 / (1 + (avg_gain / avg_loss)))

            # Trend Analysis
            trend = "NEUTRAL"
            bullish_score = 50
            if history:
                latest_close = history[-1]['close']
                if latest_close > sma_20 and rsi_14 > 50:
                    trend = "BULLISH"
                elif latest_close < sma_20 and rsi_14 < 50:
                    trend = "BEARISH"
                
                # Visual score out of 100
                bullish_score = rsi_14
                if latest_close > sma_20: bullish_score += 15
                elif latest_close < sma_20: bullish_score -= 15
                bullish_score = max(5, min(95, bullish_score))
                    
            technicals = {"sma_20": round(sma_20, 2), "rsi_14": round(rsi_14, 2), "trend": trend, "bullish_score": round(bullish_score)}
            return {"status": "success", "history": history, "technicals": technicals}
        return {"status": "error", "msg": "Graph failed"}

@app.get("/options-chain/{symbol}")
async def get_options_chain(symbol: str, ltp: float):
    """Mock Options Chain generator centered around the LTP."""
    strike_interval = 50 if ltp > 1000 else (10 if ltp > 200 else 5)
    atm_strike = round(ltp / strike_interval) * strike_interval
    chain = []
    for i in range(-4, 5):
        strike = atm_strike + (i * strike_interval)
        call_price = max(0.5, (atm_strike - strike) * 0.8 + 20) if i <= 0 else max(0.5, 20 - (i * 4))
        put_price = max(0.5, (strike - atm_strike) * 0.8 + 20) if i >= 0 else max(0.5, 20 - (abs(i) * 4))
        chain.append({
            "strike": strike,
            "call_ltp": round(call_price, 2),
            "call_oi": abs(i * 1500) + 500,
            "put_ltp": round(put_price, 2),
            "put_oi": abs(i * 1200) + 600
        })
    return {"status": "success", "data": chain}

@app.get("/portfolio/{user_id}")
async def get_user_portfolio(user_id: str):
    """
    Enhanced Portfolio Logic:
    Maps keys to names with whitespace-stripping and calculates Total Portfolio Value.
    """
    res = tables_db.list_rows(DATABASE_ID, 'portfolio', [Query.equal("user_id", user_id)])
    items = getattr(res, 'rows', getattr(res, 'documents', []))
    
    enriched_holdings = []
    total_invested = 0
    total_current_value = 0
    
    for row in items:
        # Strip whitespace to prevent "Unknown Stock" errors
        symbol_key = str(get_val(row, 'symbol', "")).strip()
        qty = get_val(row, 'quantity', 0)
        avg_price = get_val(row, 'average_price', 0)
        
        # 1. Fetch live quote to get price AND real dynamic name
        quote = await get_live_quote(symbol_key)
        curr_price = quote.get('last_price', 0)
        stock_name = quote.get('symbol', symbol_key.split('|')[-1])
        
        pnl = (curr_price - avg_price) * qty
        
        # 2. Aggregates
        total_invested += (avg_price * qty)
        total_current_value += (curr_price * qty)
        
        enriched_holdings.append({
            "name": stock_name,
            "symbol": symbol_key,
            "qty": qty,
            "avg_price": avg_price,
            "current_price": curr_price,
            "pnl": round(pnl, 2),
            "pnl_percentage": round(((curr_price - avg_price) / avg_price * 100), 2) if avg_price > 0 else 0
        })
        
    # Fetch realized PNL from profiles
    prof_res = tables_db.list_rows(DATABASE_ID, 'profiles', [Query.equal("user_id", user_id)])
    realized_pnl = 0
    if prof_res.total > 0:
        val = get_val(prof_res.rows[0], 'realized_pnl', 0)
        realized_pnl = float(val) if val is not None else 0.0
        
    return {
        "status": "success", 
        "data": enriched_holdings,
        "summary": {
            "total_invested": round(total_invested, 2),
            "total_value": round(total_current_value, 2),
            "unrealized_pnl": round(total_current_value - total_invested, 2),
            "realized_pnl": round(realized_pnl, 2),
            "total_pnl": round((total_current_value - total_invested) + realized_pnl, 2)
        }
    }

@app.post("/buy")
async def buy_stock(user_id: str, symbol: str, quantity: int, is_auto: bool = False):
    """Buy logic with weighted average price calculation and margin blocking."""
    if quantity <= 0: raise HTTPException(status_code=400, detail="Invalid quantity")
    
    price = await get_live_price(symbol)
    cost = price * quantity
    
    prof = tables_db.list_rows(DATABASE_ID, 'profiles', [Query.equal("user_id", user_id)])
    if prof.total == 0: raise HTTPException(status_code=404, detail="User not found")
    
    user_row = prof.rows[0]
    balance = get_val(user_row, 'balance', 0)

    # Calculate blocked margin for manual orders
    if not is_auto:
        try:
            pending = tables_db.list_rows(DATABASE_ID, 'orders', [Query.equal("user_id", user_id), Query.equal("status", "PENDING"), Query.equal("side", "BUY")])
            blocked = sum(get_val(o, 'quantity', 0) * get_val(o, 'price', 0) for o in pending.rows)
            if (balance - blocked) < cost:
                return {"status": "failed", "reason": f"Insufficient available balance (₹{blocked} blocked in pending orders)"}
        except: pass
    else:
        if balance < cost: return {"status": "failed", "reason": "Insufficient balance for auto execution"}

    # Update Wallet
    tables_db.update_row(DATABASE_ID, 'profiles', user_row.id, {"balance": balance - cost})
    
    # Portfolio Update
    port = tables_db.list_rows(DATABASE_ID, 'portfolio', [Query.equal("user_id", user_id), Query.equal("symbol", symbol)])

    if port.total > 0:
        existing = port.rows[0]
        old_q = get_val(existing, 'quantity', 0)
        old_a = get_val(existing, 'average_price', 0)
        new_q = old_q + quantity
        # Weighted Average Formula: (old_val + new_val) / total_qty
        new_a = ((old_a * old_q) + (price * quantity)) / new_q
        tables_db.update_row(DATABASE_ID, 'portfolio', existing.id, {"quantity": new_q, "average_price": new_a})
    else:
        tables_db.create_row(DATABASE_ID, 'portfolio', 'unique()', {
            "user_id": user_id, "symbol": symbol, "quantity": quantity, "average_price": price
        })
        
    return {"status": "success", "executed_at": price, "total_cost": cost}

@app.post("/sell")
async def sell_stock(user_id: str, symbol: str, quantity: int, is_auto: bool = False):
    """Sell logic: Deducts shares and adds profit to balance, tracking realized PNL."""
    if quantity <= 0: raise HTTPException(status_code=400, detail="Invalid quantity")
    
    price = await get_live_price(symbol)
    port = tables_db.list_rows(DATABASE_ID, 'portfolio', [Query.equal("user_id", user_id), Query.equal("symbol", symbol)])
    
    if port.total == 0: return {"status": "failed", "reason": "No holdings"}
    
    row = port.rows[0]
    owned = get_val(row, 'quantity', 0)
    avg_price = get_val(row, 'average_price', 0)
    
    if not is_auto:
        try:
            pending = tables_db.list_rows(DATABASE_ID, 'orders', [Query.equal("user_id", user_id), Query.equal("symbol", symbol), Query.equal("status", "PENDING"), Query.equal("side", "SELL")])
            blocked_qty = sum(get_val(o, 'quantity', 0) for o in pending.rows)
            if (owned - blocked_qty) < quantity:
                return {"status": "failed", "reason": f"Not enough available shares ({blocked_qty} blocked in pending orders)"}
        except: pass
    else:
        if owned < quantity: return {"status": "failed", "reason": "Not enough shares for auto execution"}
    
    # Calculate realized profit/loss
    realized_profit = (price - avg_price) * quantity
    
    # Update Portfolio
    if owned == quantity:
        tables_db.delete_row(DATABASE_ID, 'portfolio', row.id)
    else:
        tables_db.update_row(DATABASE_ID, 'portfolio', row.id, {"quantity": owned - quantity})
    
    # Update Wallet Balance and Realized PNL
    prof = tables_db.list_rows(DATABASE_ID, 'profiles', [Query.equal("user_id", user_id)])
    current_bal = get_val(prof.rows[0], 'balance', 0)
    current_bal = float(current_bal) if current_bal is not None else 0.0
    
    current_realized_pnl = get_val(prof.rows[0], 'realized_pnl', 0)
    current_realized_pnl = float(current_realized_pnl) if current_realized_pnl is not None else 0.0
    
    tables_db.update_row(DATABASE_ID, 'profiles', prof.rows[0].id, {
        "balance": current_bal + (price * quantity),
        "realized_pnl": current_realized_pnl + realized_profit
    })
    
    return {
        "status": "success", 
        "sold_at": price, 
        "total_received": price * quantity,
        "realized_profit": realized_profit
    }

@app.post("/order/advanced")
async def place_advanced_order(user_id: str, symbol: str, quantity: int, side: str, order_type: str, price: float):
    if quantity <= 0 or price <= 0:
        raise HTTPException(status_code=400, detail="Invalid parameters")
        
    side = side.upper()
    
    # 1. Fail-Safe: Check Margin / Holdings before placing order
    if side == "BUY":
        prof = tables_db.list_rows(DATABASE_ID, 'profiles', [Query.equal("user_id", user_id)])
        if prof.total == 0: raise HTTPException(status_code=404, detail="User not found")
        balance = get_val(prof.rows[0], 'balance', 0)
        try:
            pending = tables_db.list_rows(DATABASE_ID, 'orders', [Query.equal("user_id", user_id), Query.equal("status", "PENDING"), Query.equal("side", "BUY")])
            blocked = sum(get_val(o, 'quantity', 0) * get_val(o, 'price', 0) for o in pending.rows)
            cost = quantity * price
            if (balance - blocked) < cost:
                return {"status": "failed", "detail": f"Insufficient margin. Need ₹{cost}, Available: ₹{balance - blocked}"}
        except Exception as e: pass
    elif side == "SELL":
        port = tables_db.list_rows(DATABASE_ID, 'portfolio', [Query.equal("user_id", user_id), Query.equal("symbol", symbol)])
        if port.total == 0: return {"status": "failed", "detail": "No holdings to sell"}
        owned = get_val(port.rows[0], 'quantity', 0)
        try:
            pending = tables_db.list_rows(DATABASE_ID, 'orders', [Query.equal("user_id", user_id), Query.equal("symbol", symbol), Query.equal("status", "PENDING"), Query.equal("side", "SELL")])
            blocked_qty = sum(get_val(o, 'quantity', 0) for o in pending.rows)
            if (owned - blocked_qty) < quantity:
                return {"status": "failed", "detail": f"Not enough available shares to block. Owned: {owned}, Blocked: {blocked_qty}"}
        except: pass

    try:
        quote = await get_live_quote(symbol)
        stock_name = quote.get('symbol', symbol.split('|')[-1])
    except:
        stock_name = symbol.split('|')[-1]

    tables_db.create_row(DATABASE_ID, 'orders', 'unique()', {
        "user_id": user_id,
        "symbol": symbol,
        "stock_name": stock_name,
        "quantity": quantity,
        "side": side,
        "type": order_type.upper(),
        "price": price,
        "status": "PENDING"
    })
    return {"status": "success", "msg": f"{order_type} {side} order placed successfully"}

@app.get("/orders/{user_id}")
async def get_orders(user_id: str):
    """Fetch user's transaction history and pending orders."""
    try:
        res = tables_db.list_rows(DATABASE_ID, 'orders', [Query.equal("user_id", user_id)])
        orders = []
        for r in res.rows:
            orders.append({
                "id": r.id,
                "symbol": get_val(r, 'symbol'),
                "stock_name": get_val(r, 'stock_name', get_val(r, 'symbol', '').split('|')[-1]),
                "quantity": get_val(r, 'quantity'),
                "side": get_val(r, 'side'),
                "type": get_val(r, 'type'),
                "price": get_val(r, 'price'),
                "status": get_val(r, 'status')
            })
        # Return reversed so newest are first
        return {"status": "success", "data": orders[::-1]}
    except Exception as e:
        return {"status": "error", "msg": str(e)}

@app.post("/order/cancel")
async def cancel_order(order_id: str):
    """Cancel a pending order to free up margin/shares."""
    try:
        tables_db.update_row(DATABASE_ID, 'orders', order_id, {"status": "CANCELLED"})
        return {"status": "success", "msg": "Order Cancelled"}
    except Exception as e:
        return {"status": "error", "msg": str(e)}
    return {"status": "success", "msg": f"{order_type} {side} order placed successfully"}

@app.post("/watchlist/toggle")
async def toggle_watchlist(user_id: str, symbol: str):
    """Toggle a stock in the user's watchlist."""
    try:
        existing = tables_db.list_rows(DATABASE_ID, 'watchlists', [Query.equal("user_id", user_id), Query.equal("symbol", symbol)])
        if existing.total > 0:
            tables_db.delete_row(DATABASE_ID, 'watchlists', existing.rows[0].id)
            return {"status": "success", "is_watchlisted": False, "msg": "Removed from watchlist"}
        else:
            quote = await get_live_quote(symbol)
            name = quote.get('symbol', symbol.split('|')[-1])
            tables_db.create_row(DATABASE_ID, 'watchlists', 'unique()', {
                "user_id": user_id, "symbol": symbol, "name": name
            })
            return {"status": "success", "is_watchlisted": True, "msg": "Added to watchlist"}
    except Exception as e:
        return {"status": "error", "msg": str(e)}

@app.get("/leaderboard")
async def get_leaderboard():
    """Rank users by Realized PNL."""
    try:
        prof = tables_db.list_rows(DATABASE_ID, 'profiles', [Query.order_desc('realized_pnl'), Query.limit(10)])
        leaders = []
        for i, row in enumerate(prof.rows):
            leaders.append({
                "rank": i + 1,
                "user_id": get_val(row, 'user_id'),
                "realized_pnl": get_val(row, 'realized_pnl', 0)
            })
        return {"status": "success", "data": leaders}
    except Exception as e:
        return {"status": "error", "msg": str(e)}
@app.get("/watchlist/{user_id}")
async def get_watchlist(user_id: str):
    """Retrieve the user's watchlist with live prices."""
    try:
        res = tables_db.list_rows(DATABASE_ID, 'watchlists', [Query.equal("user_id", user_id)])
        watchlist = []
        for row in res.rows:
            sym = get_val(row, 'symbol')
            price = await get_live_price(sym)
            watchlist.append({
                "id": row.id,
                "symbol": sym,
                "name": get_val(row, 'name', sym),
                "live_price": price
            })
        return {"status": "success", "data": watchlist}
    except Exception as e:
        return {"status": "error", "msg": str(e)}

import xml.etree.ElementTree as ET
import urllib.parse
import urllib.request

@app.get("/news")
async def get_news(q: str):
    """Fetch live market news for a specific stock using Google News RSS."""
    try:
        url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q + ' stock india')}&hl=en-IN&gl=IN&ceid=IN:en"
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req) as response:
            if response.status == 200:
                xml_data = response.read()
                root = ET.fromstring(xml_data)
                articles = []
                for item in root.findall('./channel/item')[:5]:
                    articles.append({
                        "title": item.find('title').text,
                        "link": item.find('link').text,
                        "pubDate": item.find('pubDate').text
                    })
                return {"status": "success", "data": articles}
        return {"status": "error", "msg": "Failed to fetch news"}
    except Exception as e:
        return {"status": "error", "msg": str(e)}

async def automation_watcher():
    """Background task to match pending limit/stop orders with live prices."""
    while True:
        try:
            # 1. Backwards compatibility for old "triggers" table
            triggers_res = tables_db.list_rows(DATABASE_ID, 'triggers', [Query.equal("is_active", True)])
            for row in triggers_res.rows:
                price = await get_live_price(get_val(row, 'symbol'))
                if price >= get_val(row, 'upper_cap', 999999) or price <= get_val(row, 'lower_cap', 0):
                    print(f"🤖 AUTO-SELL (TRIGGER): {get_val(row, 'symbol')} at {price}")
                    await sell_stock(get_val(row, 'user_id'), get_val(row, 'symbol'), 1)
                    tables_db.update_row(DATABASE_ID, 'triggers', row.id, {"is_active": False})
                    
            # 2. Process new "orders" table
            try:
                orders_res = tables_db.list_rows(DATABASE_ID, 'orders', [Query.equal("status", "PENDING")])
                for order in orders_res.rows:
                    user_id = get_val(order, 'user_id')
                    symbol = get_val(order, 'symbol')
                    qty = get_val(order, 'quantity')
                    side = get_val(order, 'side')
                    o_type = get_val(order, 'type')
                    target = get_val(order, 'price')
                    
                    price = await get_live_price(symbol)
                    if price == 0: continue
                    
                    executed = False
                    if o_type == "LIMIT" and side == "BUY" and price <= target:
                        print(f"🤖 LIMIT BUY EXECUTING: {symbol} at {price}")
                        res = await buy_stock(user_id, symbol, qty, is_auto=True)
                        if res.get("status") == "success": executed = True
                        else: tables_db.update_row(DATABASE_ID, 'orders', order.id, {"status": "FAILED"})
                    elif o_type == "LIMIT" and side == "SELL" and price >= target:
                        print(f"🤖 LIMIT SELL EXECUTING: {symbol} at {price}")
                        res = await sell_stock(user_id, symbol, qty, is_auto=True)
                        if res.get("status") == "success": executed = True
                        else: tables_db.update_row(DATABASE_ID, 'orders', order.id, {"status": "FAILED"})
                    elif o_type == "STOP_LOSS" and side == "SELL" and price <= target:
                        print(f"🤖 STOP LOSS EXECUTING: {symbol} at {price}")
                        res = await sell_stock(user_id, symbol, qty, is_auto=True)
                        if res.get("status") == "success": executed = True
                        else: tables_db.update_row(DATABASE_ID, 'orders', order.id, {"status": "FAILED"})
                        
                    if executed:
                        tables_db.update_row(DATABASE_ID, 'orders', order.id, {"status": "EXECUTED"})
            except Exception as e:
                # 'orders' table might not exist yet
                pass
                
            await asyncio.sleep(20)
        except Exception as e:
            print(f"Watcher error: {e}")
            await asyncio.sleep(20)

@app.on_event("startup")
async def startup_event():
    asyncio.create_task(automation_watcher())

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)