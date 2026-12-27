<%-- 
    Document   : index
    Created on : 6 avr. 2016, 17:16:30
    Author     : KKOFFI
--%>

<%@page import="util.Constant"%>
<%@page import="util.JetonDeploiement"%>
<%@page import="bll.userManagement.user"%>
<%@page import="dal.TRole"%>
<%@page import="bll.entity.EntityData"%>
<%@page contentType="text/html" pageEncoding="UTF-8"%>
<!DOCTYPE html>
<html>
    <head>
        <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <link rel="icon" type="image/x-icon" sizes="16x16 24x24 32x32 48x48" href="../resources/images/favicon.ico?v=3" /> 
        <!-- version standart //--> 
        <link rel="icon" type="image/png" sizes="256x256" href="../resources/images/favicon.png?v=3" />
        <link rel="manifest" href="../manifest.json?v=3" />
        <%@page import="dal.dataManager"  %>
        <%@page import="java.util.*"  %>
        <%@page import="multilangue.Translate"  %>
        <%@page import="toolkits.utils.date"  %>
        <%@page import="dal.TUser"  %>
        <%@page import="toolkits.parameters.commonparameter"  %>
        <%@page import="toolkits.web.json"  %>
        <%@page import="org.json.JSONObject"  %>
        <%@page import="org.json.JSONArray"  %>
        <%@page import="toolkits.utils.jdom"  %>
        <%@page import="toolkits.utils.logger"  %>
        <%@page import="java.text.SimpleDateFormat"  %>
        <%@page import="dal.TPrivilege"  %>
        <%@page import="bll.userManagement.privilege"  %>


        <%
            TUser OTUser = (TUser) session.getAttribute(Constant.AIRTIME_USER);
            // new logger().OCategory.info("OTUser  session ---- " + OTUser.getStrLOGIN());

            if (OTUser == null) {
        %>

        <script>
            window.location.replace("../security/index.html?content=panelInfos.jsp&lng=fr");
        </script>

        <%
                return;
            }
            String roleId = (String) session.getAttribute(Constant.USER_ROLE_ID);

        %> 
        <script type="text/javascript">
            sessionStorage.setItem("connecteduser", '<%=roleId%>');
            /* utilisateur de cette page : envoye a chaque requete, refuse (409) si la session a change de compte */
            window.PRESTIGE_UTILISATEUR = '<%= String.valueOf(OTUser.getLgUSERID()).replaceAll("[^A-Za-z0-9_-]", "") %>';
            /* jeton du deploiement : ajoute a l'adresse des scripts et styles de Prestige (a jour apres chaque deploiement) */
            window.PRESTIGE_VERSION_RESSOURCES = '<%= JetonDeploiement.JETON %>';

        </script>
        <title><%= jdom.APP_NAME%> :: Ver <%= jdom.APP_VERSION%></title>
        <!-- <x-compile> -->
        <!-- <x-bootstrap> -->
        <!-- Font Awesome 6 : servi par l'application, et non par un CDN.
             Cette feuille bloque le rendu de la page : tant qu'elle n'est pas recue, l'ecran
             reste blanc. Passer par cdnjs imposait donc a chaque connexion une resolution DNS
             puis une negociation TLS vers l'exterieur, d'ou l'attente "Etablissement d'une
             liaison TLS avec cdnjs.cloudflare.com" - et un poste sans acces Internet restait
             bloque jusqu'au delai d'expiration.
             Le fichier est celui du paquet officiel 6.5.1, identique au bit pres a celui du CDN
             (son empreinte sha512 correspond a l'attribut integrity qui figurait ici). -->
        <link rel="stylesheet" type="text/css" href="resources/font-awesome-6.5.1/css/all.min.css" />
        <!-- Navigation moderne -->
        <link rel="stylesheet" type="text/css" href="resources/css/navigation.css?v=<%= JetonDeploiement.JETON %>" />
        <!-- Themes du menu A, C, D au choix de l'utilisateur (le menu actuel reste par defaut) -->
        <link rel="stylesheet" type="text/css" href="resources/css/menu-prestige.css?v=<%= JetonDeploiement.JETON %>" />
        <!-- Barre de defilement horizontale flottante des grilles qui debordent (option 3 de la maquette D) -->
        <link rel="stylesheet" type="text/css" href="resources/css/barre-horizontale.css?v=<%= JetonDeploiement.JETON %>" />
        <link rel="stylesheet" href="bootstrap.css?v=<%= JetonDeploiement.JETON %>">
        <!-- Header moderne (theme navy aligne sur la navigation) :
             charge APRES bootstrap.css pour primer sur le theme KitchenSink -->
        <link rel="stylesheet" type="text/css" href="resources/css/header.css?v=<%= JetonDeploiement.JETON %>" />
        <!-- Refonte ecran de vente (direction A) : surcharge visuelle uniquement -->
        <link rel="stylesheet" type="text/css" href="resources/css/vente-theme.css?v=<%= JetonDeploiement.JETON %>" />
        <script src="resources/js/sans-unload.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Experience utilisateur (RUM) : temps d'ecran et d'appel, avant tout autre script qui appelle le serveur -->
        <script src="resources/js/mesures-rum.js?v=<%= JetonDeploiement.JETON %>"></script>
        <script src="ext/ext-all.js"></script>
        <!-- Fichiers d'ecran charges par le reseau : avec le jeton du deploiement (avant scripts-groupes.js) -->
        <script src="resources/js/version-ressources.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Connexion simultanee (RAPPORT_CHARGE_2026-10-29, § 4.6) : les scripts des ecrans en un seul appel, puis
             Ext.Loader les prend dans cette table au lieu de ~1 000 requetes. Sans la table, rien ne change. -->
        <script src="../api/v1/ecrans/scripts.js"></script>
        <script src="resources/js/scripts-groupes.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Empeche ExtJS de couper la fin du texte des info-bulles et des boites de
             message (on lisait "Avoir deja" au lieu de "Avoir deja certifie"). A charger
             apres ext-all.js. -->
        <script src="resources/js/correctifs-affichage.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Sonde des gels de page (10/12) : n'installe rien tant que SONDE_GELS_ACTIF ne vaut pas 1 -->
        <script src="resources/js/sonde-gels.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Metro (choix du 25/10) : monte dans Prestige par mainmenumanager, sans iframe -->
        <link rel="stylesheet" type="text/css" href="metro/metro.css?v=<%= JetonDeploiement.JETON %>" />
        <script src="metro/metro-icones.js?v=<%= JetonDeploiement.JETON %>"></script>
        <script src="metro/metro.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Controle de saisie commun (dates impossibles refusees au lieu d'etre decalees) -->
        <script src="resources/js/mode-fne.js?v=<%= JetonDeploiement.JETON %>"></script>
        <script src="resources/js/controle-saisie.js?v=<%= JetonDeploiement.JETON %>"></script>
        <script src="resources/js/selecteur-periodes.js?v=<%= JetonDeploiement.JETON %>"></script>
        <script src="resources/js/veille-geometrie.js?v=<%= JetonDeploiement.JETON %>"></script>
        <script src="resources/js/menu-prestige.js?v=<%= JetonDeploiement.JETON %>"></script>
        <script src="resources/js/barre-horizontale.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Banniere « session WhatsApp a reconnecter » (droits verifies par le serveur) -->
        <script src="resources/js/alerte-whatsapp.js?v=<%= JetonDeploiement.JETON %>"></script>
        <script src="resources/js/toasts-internes.js?v=<%= JetonDeploiement.JETON %>"></script>
        <script src="resources/js/acces-rapides.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Rappel « date et heure du systeme fausses » (tous les utilisateurs, toutes les 5 minutes) -->
        <script src="resources/js/alerte-horloge.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Ventes en saisie : signal de l'ecran, interruption, choix du Retour (cahier du 24/11, point 2) -->
        <script src="resources/js/saisie-vente.js?v=<%= JetonDeploiement.JETON %>"></script>
        <!-- Generateur de code CIP interne : bouton « + » des fiches de creation d'article -->
        <script src="resources/js/code-cip.js?v=<%= JetonDeploiement.JETON %>"></script>

        <script src="bootstrap.js?v=<%= JetonDeploiement.JETON %>"></script>

        <!-- </x-bootstrap> -->

        <script type="text/javascript" src="../resources/boostrap/bb/js/jquery.min.js"></script>
         <%-- ExtJS est deja charge par ext/ext-all.js ci-dessus. Ne pas charger include-ext.js ici :
             ce helper de developpement tente d'injecter un theme dont l'URL n'est pas definie et
             provoque une requete parasite vers /prestige/general/undefined. 
         <script type="text/javascript" src="include-ext.js"></script>
         --%>

        <script type="text/javascript" src="../resources/js/modernizr-2.6.2.min.js"></script>
        <script src="ext/locale/ext-lang-fr.js" type="text/javascript"></script>
        <script src="app.js?v=<%= JetonDeploiement.JETON %>"></script>

        <link href="../resources/font-awesome-4.5.0/css/font-awesome.min.css" rel="stylesheet" type="text/css">

        <style>
            #prestige-toast-container {
                position: fixed; top: 15px; right: 15px; z-index: 99999;
                width: 320px; pointer-events: none;
            }
            .prestige-toast {
                background: #4a4a4a; color: #fff;
                border-left: 4px solid #e74c3c;
                border-radius: 4px; padding: 12px 14px;
                margin-bottom: 8px; font-size: 13px; line-height: 1.4;
                box-shadow: 0 3px 10px rgba(0,0,0,.35);
                pointer-events: all; cursor: pointer;
                opacity: 0; transition: opacity .3s ease;
            }
            .prestige-toast.visible { opacity: 1; }
            .prestige-toast .pt-title { font-weight: bold; margin-bottom: 4px; font-size: 13px; }
            .prestige-toast .pt-close {
                float: right; margin-left: 8px; font-size: 16px;
                line-height: 1; cursor: pointer; color: #ccc;
            }
            .prestige-toast.reserve-toast { border-left-color: #e74c3c; }
        </style>

        <script type="text/javascript">
            // Mini systeme toast sans dependance
            function prestigeToast(title, message, options) {
                options = options || {};
                var container = document.getElementById('prestige-toast-container');
                if (!container) {
                    container = document.createElement('div');
                    container.id = 'prestige-toast-container';
                    document.body.appendChild(container);
                }
                var el = document.createElement('div');
                el.className = 'prestige-toast' + (options.cls ? ' ' + options.cls : '');
                el.innerHTML = '<span class="pt-close" title="Fermer">&times;</span>'
                    + '<div class="pt-title">' + title + '</div>'
                    + '<div>' + message + '</div>';
                container.appendChild(el);
                setTimeout(function () { el.classList.add('visible'); }, 30);
                var closeDelay = options.autoHideDelay || (options.autoHide === false ? 0 : 8000);
                var tid;
                function dismiss() {
                    clearTimeout(tid);
                    el.classList.remove('visible');
                    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 350);
                }
                el.querySelector('.pt-close').addEventListener('click', function (e) {
                    e.stopPropagation(); dismiss();
                });
                if (closeDelay > 0) { tid = setTimeout(dismiss, closeDelay); }
                if (options.onClick) { el.addEventListener('click', function () { dismiss(); options.onClick(); }); }
                return el;
            }
            // Compatibilite code existant NotifiSendPostPersonalMessage
            function freeowCompat(title, msg, opts) {
                opts = opts || {};
                prestigeToast(title, msg, { autoHide: opts.autoHide !== false, autoHideDelay: opts.autoHideDelay || 8000 });
            }
        </script>

        <script type="text/javascript">

            //code ajouté pr la gestion des langues
            $(function () {
                // Alerte reserve desactivee : remplacee par le centre de notifications (cloche)
                // checkReassortReserve();
            });

            function checkReassortReserve() {
                $.get("${pageContext.request.contextPath}/api/v1/reserve/suggestions?start=0&limit=1", {}, function (response) {
                    try {
                        var obj = (typeof response === 'string') ? jQuery.parseJSON(response) : response;
                        var total = obj && obj.total ? parseInt(obj.total, 10) : 0;
                        if (total > 0) {
                            prestigeToast(
                                '<i class="fa fa-exclamation-circle" style="color:#e74c3c"></i> Gestion des reserves',
                                total + ' article(s) a reassortir selon les suggestions.<br/><small style="color:#bbb;">Cliquez pour ouvrir la gestion des reserves.</small>',
                                {
                                    cls: 'reserve-toast',
                                    autoHide: true,
                                    autoHideDelay: 10000,
                                    onClick: function () {
                                        try {
                                            testextjs.app.getController('App').onLoadNewComponent("reservemanager", "Gestion des reserves", "");
                                        } catch (e) {}
                                    }
                                }
                            );
                        }
                    } catch (e) {}
                });
            }

            function updateALLData() {
                UpdateNotification();
            }

            function updateSmsMiDay() {
                updateSmsMiDayNotification();
            }

            function GenerateALLDataForAvoir() {
                GenerateALLDataForAvoirNotification();
            }



            function UpdateNotification() {
                $.get("../webservices/sm_user/outboudmessage/ws_check_notification_web.jsp", {}, function (response) {

                    var obj = jQuery.parseJSON(response);

                    var DETAIL_MESSAGE = obj.results[0].message;

                    if (obj.results[0].statut == "1") {
                        NotifiSendPostPersonalMessage(DETAIL_MESSAGE);
                    }
                });
            }

            function updateSmsMiDayNotification() {
                $.get("../webservices/sm_user/outboudmessage/ws_check_notification_mijournee_web.jsp", {}, function (response) {
                    var obj = jQuery.parseJSON(response);
                    var DETAIL_MESSAGE = obj.results[0].message;
                    if (obj.results[0].statut == "1") {
                        NotifiSendPostPersonalMessage(DETAIL_MESSAGE);
                    }
                });

            }


            function GenerateALLDataForAvoirNotification() {
                $.get("../webservices/sm_user/outboudmessage/ws_check_notificationavoir_web.jsp", {}, function (response) {

                    var obj = jQuery.parseJSON(response);

                    var DETAIL_MESSAGE = obj.results[0].message;
                    if (obj.results[0].statut == "1") {
                        NotifiSendPostPersonalMessage(DETAIL_MESSAGE);
                    }
                });
            }

            function NotifiSendPostPersonalMessage(Oval) {
                prestigeToast("Notification-Gestion des sms", Oval, { autoHide: false });
            }
            //fin code ajouté pr la gestion des langues
        </script>
    </head>
    <body>

        <!-- Conteneur des toasts prestige -->
        <div id="prestige-toast-container"></div>

    </body>
</html>
