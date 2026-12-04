// Development preview only: separate product/NSIS identity and no stable feed.
module.exports={
  appId:'com.local.qingyue.studio',
  productName:'轻阅 Studio',
  executableName:'QingYueStudio',
  extraMetadata:{name:'qingyue-studio',version:'0.9.0-alpha.1',description:'轻阅 Studio',qingyueEdition:'studio'},
  electronDist:'node_modules/electron/dist',
  asar:true,
  directories:{output:'release/studio'},
  files:[{from:'dist-studio',to:'dist',filter:['**/*']},'electron/**/*','build/studio-icon.png','build/studio-icon.ico','package.json'],
  win:{icon:'build/studio-icon.ico',target:['nsis','portable']},
  publish:null,
  portable:{artifactName:'QingYue-Studio-0.9.0-alpha.1-Portable-x64.exe',requestExecutionLevel:'user'},
  nsis:{artifactName:'QingYue-Studio-0.9.0-alpha.1-Setup-x64.exe',oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,createDesktopShortcut:true,createStartMenuShortcut:true,shortcutName:'轻阅 Studio',installerIcon:'build/studio-icon.ico',uninstallerIcon:'build/studio-icon.ico',installerHeaderIcon:'build/studio-icon.ico',deleteAppDataOnUninstall:false}
};
