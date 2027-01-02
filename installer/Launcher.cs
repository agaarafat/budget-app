// "Household Budget.exe": starts the app without a console window, opens the browser and stays as an
// icon next to the clock. Compiled by build.mjs with the C# compiler that is part of Windows (C# 5).
//   --quit            closes a running copy and waits for it (used by the installer)
//   --reset-login     removes a forgotten password
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Household Budget")]
[assembly: AssemblyProduct("Household Budget")]

static class Launcher
{
    const string Name = "Household Budget";
    const int FirstPort = 47821; // the same port each time, so the browser keeps the shopping list ticks
    static readonly string Dir = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Home = Path.Combine(
        Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Name);
    static readonly List<string> Output = new List<string>();
    static Process server;
    static string url;
    static volatile bool closing;

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        string arg = args.Length > 0 ? args[0] : "";
        using (var quit = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\HouseholdBudget.Quit"))
        using (var open = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\HouseholdBudget.Open"))
        using (var mutex = new Mutex(false, @"Local\HouseholdBudget.Running"))
        {
            if (arg == "--quit") return CloseRunning(mutex, quit) ? 0 : 1;
            if (arg == "--reset-login") return ResetLogin(mutex, quit);
            if (!Take(mutex, 0)) // already running: it opens the browser
            {
                AllowSetForegroundWindow(-1); // the click was on this copy, so let the running one bring up a window
                open.Set();
                return 0;
            }
            try
            {
                quit.Reset(); open.Reset();
                return Run(quit, open, arg != "--no-browser");
            }
            finally { mutex.ReleaseMutex(); }
        }
    }

    static bool Take(Mutex mutex, int ms)
    {
        try { return mutex.WaitOne(ms); } catch (AbandonedMutexException) { return true; }
    }

    static bool CloseRunning(Mutex mutex, EventWaitHandle quit)
    {
        if (!Take(mutex, 0))
        {
            quit.Set();
            if (!Take(mutex, 30000)) return false;
        }
        quit.Reset();
        mutex.ReleaseMutex();
        return true;
    }

    static int ResetLogin(Mutex mutex, EventWaitHandle quit)
    {
        if (MessageBox.Show("Remove the username and password of Household Budget?\n\nYour budget data is kept. You can set a new password in Settings.",
            Name, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 0;
        if (!CloseRunning(mutex, quit)) { Fail("Household Budget could not be closed. Restart the PC and try again."); return 1; }
        using (var p = Process.Start(Node(@"scripts\reset-login.mjs", FirstPort)))
        {
            p.StandardInput.Close();
            p.OutputDataReceived += delegate { };
            p.BeginOutputReadLine();
            string error = p.StandardError.ReadToEnd();
            p.WaitForExit();
            if (p.ExitCode != 0) { Fail("The password could not be removed.\n\n" + error); return 1; }
        }
        MessageBox.Show("The password was removed. Open Household Budget again.", Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
        return 0;
    }

    static ProcessStartInfo Node(string script, int port)
    {
        string app = Path.Combine(Dir, "app");
        var info = new ProcessStartInfo(Path.Combine(app, "node.exe"), "--disable-warning=ExperimentalWarning \"" + Path.Combine(app, script) + "\"");
        info.WorkingDirectory = app;
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.RedirectStandardInput = info.RedirectStandardOutput = info.RedirectStandardError = true;
        info.EnvironmentVariables["HB_DATA_DIR"] = Path.Combine(Home, "data");
        info.EnvironmentVariables["HB_STARTER"] = "general";
        info.EnvironmentVariables["HB_LAUNCHER"] = "1"; // stop when the input closes, which also happens if this program is ended by force
        info.EnvironmentVariables["PORT"] = port.ToString();
        info.EnvironmentVariables.Remove("NODE_OPTIONS");
        return info;
    }

    static int FreePort()
    {
        for (int port = FirstPort; port < FirstPort + 20; port++)
        {
            var l = new TcpListener(IPAddress.Loopback, port);
            l.ExclusiveAddressUse = true;
            try { l.Start(); l.Stop(); return port; } catch (SocketException) { }
        }
        return FirstPort;
    }

    static int Run(EventWaitHandle quit, EventWaitHandle open, bool browser)
    {
        int port = FreePort();
        url = "http://localhost:" + port;
        try
        {
            Directory.CreateDirectory(Home);
            server = Process.Start(Node(@"server\index.js", port));
        }
        catch (Exception e) { Fail("Household Budget could not start.\n\n" + e.Message); return 1; }
        DataReceivedEventHandler keep = delegate(object s, DataReceivedEventArgs e)
        {
            if (e.Data == null) return;
            lock (Output) { Output.Add(e.Data); if (Output.Count > 200) Output.RemoveAt(0); }
        };
        server.OutputDataReceived += keep; server.ErrorDataReceived += keep;
        server.BeginOutputReadLine(); server.BeginErrorReadLine();

        int result = 0;
        using (var icon = new NotifyIcon())
        using (var timer = new System.Windows.Forms.Timer())
        {
            var menu = new ContextMenuStrip();
            menu.Items.Add("Open Household Budget", null, delegate { Browse(); });
            menu.Items.Add("Close Household Budget", null, delegate { Application.Exit(); });
            menu.Items[0].Font = new Font(menu.Font, FontStyle.Bold);
            icon.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            icon.Text = Name + " (starting)";
            icon.ContextMenuStrip = menu;
            icon.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Browse(); };
            icon.Visible = true;

            bool ready = false, wanted = browser;
            var started = Stopwatch.StartNew();
            var poll = new Thread(delegate() { while (!closing && !Answers()) Thread.Sleep(200); });
            poll.IsBackground = true;
            poll.Start();
            timer.Interval = 200;
            timer.Tick += delegate
            {
                if (quit.WaitOne(0)) { Application.Exit(); return; }
                if (server.HasExited)
                {
                    timer.Stop(); icon.Visible = false; result = 1;
                    server.WaitForExit();
                    string text; lock (Output) text = string.Join("\n", Output.ToArray());
                    Fail("Household Budget stopped unexpectedly. Your saved data is not affected.\n\n" + (text.Length > 1200 ? text.Substring(text.Length - 1200) : text));
                    Application.Exit();
                    return;
                }
                if (open.WaitOne(0)) { if (ready) Browse(); else wanted = true; }
                if (!ready && !poll.IsAlive)
                {
                    ready = true;
                    icon.Text = Name;
                    if (wanted) Browse();
                    icon.ShowBalloonTip(8000, Name, "Household Budget is open in your browser. To close it, right-click this icon.", ToolTipIcon.Info);
                }
                else if (!ready && started.ElapsedMilliseconds > 90000)
                {
                    timer.Stop(); result = 1;
                    Fail("Household Budget is taking too long to start. Restart the PC and try again.");
                    Application.Exit();
                }
            };
            timer.Start();
            Application.Run();
            closing = true;
            icon.Visible = false;
        }
        Stop();
        return result;
    }

    static bool Answers()
    {
        try
        {
            var r = (HttpWebRequest)WebRequest.Create(url.Replace("localhost", "127.0.0.1") + "/api/session");
            r.Timeout = 3000; r.Proxy = null;
            using (var x = (HttpWebResponse)r.GetResponse()) return x.StatusCode == HttpStatusCode.OK;
        }
        catch (WebException) { return false; }
    }

    static void Browse()
    {
        try { Process.Start(url); }
        catch (Exception) { MessageBox.Show("Open this address in your browser:\n\n" + url, Name); return; }
        var t = new Thread(BringToFront);
        t.IsBackground = true;
        t.Start();
    }

    // A browser that is already open adds the page as a tab, but can leave its window minimized or behind
    // others. Wait for the window showing the page and bring it up, in the size it had before.
    static void BringToFront()
    {
        for (int i = 0; i < 50 && !closing; i++)
        {
            Thread.Sleep(200);
            IntPtr found = IntPtr.Zero;
            EnumWindows(delegate(IntPtr h, IntPtr x)
            {
                if (!IsWindowVisible(h)) return true;
                var title = new StringBuilder(256); GetWindowText(h, title, title.Capacity);
                if (!title.ToString().StartsWith(Name + " ")) return true; // the page title, then the browser's name
                var kind = new StringBuilder(256); GetClassName(h, kind, kind.Capacity);
                string k = kind.ToString();
                if (k != "MozillaWindowClass" && !k.StartsWith("Chrome_WidgetWin")) return true; // Firefox; Chrome, Edge and others
                found = h;
                return false;
            }, IntPtr.Zero);
            if (found == IntPtr.Zero) continue;
            // Only once, so a window the user minimizes right after is left alone.
            if (IsIconic(found)) ShowWindowAsync(found, 9); // SW_RESTORE
            for (int n = 0; n < 4 && GetForegroundWindow() != found; n++) { SetForegroundWindow(found); Thread.Sleep(100); }
            return;
        }
    }

    delegate bool WindowProc(IntPtr h, IntPtr x);
    [DllImport("user32.dll")] static extern bool EnumWindows(WindowProc f, IntPtr x);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int how);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int process);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int max);

    // Closing the input tells the server to save a last backup, close the databases and stop.
    static void Stop()
    {
        if (server.HasExited) return;
        try { server.StandardInput.Close(); } catch (IOException) { }
        if (!server.WaitForExit(20000)) { try { server.Kill(); } catch (InvalidOperationException) { } }
    }

    static void Fail(string text) { MessageBox.Show(text, Name, MessageBoxButtons.OK, MessageBoxIcon.Error); }
}
