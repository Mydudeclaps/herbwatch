-- The release script prepends the tracked item IDs.
-- Only record actual price updates. A cached quote at login is not a new scan.
local frame, status = CreateFrame("Frame"), "Waiting for Auctionator"
local market
local function connect()
  local db = Auctionator and Auctionator.Database
  local realms = {["PvE Alliance"]="normal.alliance",["PvE Horde"]="normal.horde",
    ["PvP Alliance"]="pvp.alliance",["PvP Horde"]="pvp.horde"}
  local realm = realms[GetRealmName() .. " " .. (UnitFactionGroup("player"))]
  if GetCurrentRegion() ~= 1 or not realm then
    status = "Supported on US Normal and PvP faction markets only"
    return
  end
  market = "forever." .. realm .. ".us:"
  local prefix = "HW1:" .. market
  HerbwatchScans = HerbwatchScans or {}
  if not (db and db.SetPrice) then
    status = "No compatible Auctionator database. Use /herbwatch tsm for TSM."
    return
  end
  status = "Recording " .. realm .. " US"
  -- Internal Auctionator hook. Check against new versions before distributing.
  hooksecurefunc(db, "SetPrice", function(_, key, price)
    local id = tonumber(key)
    if items[id] and type(price) == "number" and price >= 1 then
      table.insert(HerbwatchScans, prefix .. GetServerTime() .. ":" .. id .. ":" .. math.floor(price))
    end
  end)
end
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function() C_Timer.After(3, connect) end)
SLASH_HERBWATCH1 = "/herbwatch"
SlashCmdList["HERBWATCH"] = function(command)
  if command == "tsm" and market then
    local count = 0
    local t = GetServerTime()
    if TSM_API and TSM_API.GetCustomPriceValue then
      for id in pairs(items) do
        local ok, price = pcall(TSM_API.GetCustomPriceValue, "DBMinBuyout", "i:" .. id)
        if ok and type(price) == "number" and price >= 1 then
          table.insert(HerbwatchScans, "TS1:" .. market .. t .. ":" .. id .. ":" .. math.floor(price))
          count = count + 1
        end
      end
    end
    if count == 0 then
      print("Herbwatch: No TSM DBMinBuyout values available. Nothing saved.")
    else
      print("Herbwatch: " .. count .. " TSM values captured. Cached prices may be older. /reload to save.")
    end
    return
  end
  print("Herbwatch: " .. status .. ". " .. #(HerbwatchScans or {}) .. " quotes. /reload to save.")
end
