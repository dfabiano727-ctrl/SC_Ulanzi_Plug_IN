param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('atc', 'gear', 'flightready', 'power', 'engines', 'shields', 'weapons', 'lights', 'vtol', 'decoupled', 'cruise', 'masternav', 'mobiglas', 'powerenginesup', 'powerenginesdown', 'powershieldsup', 'powershieldsdown', 'powerweaponsup', 'powerweaponsdown')]
  [string]$Action
)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

public static class StarCitizenHotkey {
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public InputUnion data; }
  [StructLayout(LayoutKind.Explicit)] struct InputUnion {
    [FieldOffset(0)] public KEYBDINPUT keyboard;
    [FieldOffset(0)] public MOUSEINPUT mouse;
  }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT {
    public ushort vk, scan; public uint flags, time; public UIntPtr extra;
  }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT {
    public int dx, dy; public uint mouseData, flags, time; public UIntPtr extra;
  }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);

  static bool GameFocused() {
    uint pid;
    IntPtr window = GetForegroundWindow();
    if (window == IntPtr.Zero || GetWindowThreadProcessId(window, out pid) == 0) return false;
    try { return String.Equals(Process.GetProcessById((int)pid).ProcessName, "StarCitizen", StringComparison.OrdinalIgnoreCase); }
    catch (ArgumentException) { return false; }
  }
  static INPUT Key(ushort scan, bool up, bool extended) {
    INPUT input = new INPUT();
    input.type = 1;
    input.data.keyboard.scan = scan;
    input.data.keyboard.flags = 8u | (up ? 2u : 0u) | (extended ? 1u : 0u);
    return input;
  }
  static void Send(INPUT input) {
    if (SendInput(1, new INPUT[] { input }, Marshal.SizeOf(typeof(INPUT))) != 1)
      throw new InvalidOperationException("Windows refused keyboard input (check game permissions).");
  }
  public static void Press(ushort key, ushort modifier, bool rightAlt, int holdMs) {
    if (!GameFocused()) throw new InvalidOperationException("Star Citizen must be the active window.");
    foreach (int vk in new int[] { 0x10, 0x11, 0x12, 0x5B, 0x5C })
      if ((GetAsyncKeyState(vk) & 0x8000) != 0) throw new InvalidOperationException("Release modifier keys before using the deck.");
    bool modifierDown = false, keyDown = false;
    try {
      if (modifier != 0) { Send(Key(modifier, false, rightAlt)); modifierDown = true; }
      if (!GameFocused()) throw new InvalidOperationException("Star Citizen lost focus.");
      Send(Key(key, false, false)); keyDown = true;
      for (int elapsed = 0; elapsed < holdMs; elapsed += 50) {
        Thread.Sleep(Math.Min(50, holdMs - elapsed));
        if (!GameFocused()) throw new InvalidOperationException("Star Citizen lost focus.");
      }
    } finally {
      if (keyDown) Send(Key(key, true, false));
      if (modifierDown) Send(Key(modifier, true, rightAlt));
    }
  }
}
'@

$bindings = @{
  atc = @(0x31, 0x38, $false, 70)
  gear = @(0x31, 0, $false, 70)
  flightready = @(0x13, 0x38, $true, 70)
  power = @(0x16, 0, $false, 70)
  engines = @(0x17, 0, $false, 70)
  shields = @(0x18, 0, $false, 70)
  weapons = @(0x19, 0, $false, 70)
  lights = @(0x26, 0, $false, 70)
  vtol = @(0x25, 0, $false, 70)
  decoupled = @(0x2e, 0, $false, 70)
  cruise = @(0x2e, 0x38, $false, 70)
  masternav = @(0x30, 0, $false, 1200)
  mobiglas = @(0x3b, 0, $false, 70)
  powerweaponsup = @(0x3f, 0, $false, 70)
  powerweaponsdown = @(0x3f, 0x38, $false, 70)
  powerenginesup = @(0x40, 0, $false, 70)
  powerenginesdown = @(0x40, 0x38, $false, 70)
  powershieldsup = @(0x41, 0, $false, 70)
  powershieldsdown = @(0x41, 0x38, $false, 70)
}
$binding = $bindings[$Action]
[StarCitizenHotkey]::Press($binding[0], $binding[1], $binding[2], $binding[3])
