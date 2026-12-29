// Architecture-board-Setup.exe: the installer as one file. It holds install.ps1, runs it, and removes it again.
// The script does all the work, so what this file installs is always the newest version on GitHub.
// Built by make-setup.ps1 with the compiler that comes with Windows, so keep to C# 5.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;

[assembly: AssemblyTitle("Install Architecture board")]
[assembly: AssemblyProduct("Architecture board")]
[assembly: AssemblyCompany("Lebowzz")]
[assembly: AssemblyCopyright("Copyright (c) 2026 Lebowzz")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Setup {
  // Quotes one argument the way Windows programs read it.
  static string Quote(string a) {
    var s = new StringBuilder("\"");
    int slashes = 0;
    foreach (char c in a) {
      if (c == '\\') { slashes++; continue; }
      s.Append('\\', c == '"' ? slashes * 2 + 1 : slashes).Append(c);
      slashes = 0;
    }
    return s.Append('\\', slashes * 2).Append('"').ToString();
  }

  static int Main(string[] args) {
    int code = 1;
    string folder = Path.Combine(Path.GetTempPath(), "architecture-board-setup-" + Guid.NewGuid().ToString("N"));
    try {
      if (!Console.IsOutputRedirected) Console.Title = "Install Architecture board";
      Directory.CreateDirectory(folder);
      string script = Path.Combine(folder, "install.ps1");
      using (var from = Assembly.GetExecutingAssembly().GetManifestResourceStream("install.ps1"))
      using (var to = File.Create(script)) from.CopyTo(to);

      var line = new StringBuilder("-NoProfile -ExecutionPolicy Bypass -File ").Append(Quote(script));
      foreach (string a in args) line.Append(' ').Append(Quote(a));
      string powershell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
      using (var p = Process.Start(new ProcessStartInfo(powershell, line.ToString()) { UseShellExecute = false })) { p.WaitForExit(); code = p.ExitCode; }
    } catch (Exception e) { Console.WriteLine("The installer could not start: " + e.Message); }
    try { Directory.Delete(folder, true); } catch { }
    if (!Console.IsInputRedirected) { Console.WriteLine(); Console.Write("Press any key to close this window."); Console.ReadKey(true); }
    return code;
  }
}
