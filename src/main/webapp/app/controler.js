function Doconnexion(str_LOGIN, Str_PASSWORD) {
    //  alert(str_LOGIN);
    $("#loader").show();

    jQuery.get("../webservices/usermanagement/ws_login.jsp?str_LOGIN=" + str_LOGIN + "&Str_PASSWORD=" + Str_PASSWORD, function (json, textStatus) {
        // alert(json);
        var obj = jQuery.parseJSON(json);
        if (obj[0].code_statut == "1") {
            if (Modernizr.localstorage) {
//                alert(obj[0].lg_EMPLACEMENT_ID);
                var xtypeuser = obj[0].xtypeuser;
                localStorage.setItem("xtypeuser", xtypeuser);
                localStorage.setItem("OFFICINE", obj[0].OFFICINE);
                localStorage.setItem("str_PIC", obj[0].str_PIC);
                localStorage.setItem("lg_EMPLACEMENT_ID", obj[0].lg_EMPLACEMENT_ID);

                window.location.replace("../general/");
            }

            //    window.location.replace("../general/");
        } else {
            alert(obj[0].desc_statut);

        }
        $("#loader").hide();
    });

}

/*
 * Message de la page de connexion (13/10) : affiche dans la page, jamais de fenetre. Vide = message efface.
 * Ancienne page sans zone de message : fenetre d'alerte comme avant.
 */
function messageConnexion(texte) {
    var zone = document.getElementById('pl-message');
    if (!zone) {
        if (texte) {
            alert(texte);
        }
        return;
    }
    zone.textContent = texte || '';
    zone.hidden = !texte;
}

/* Session ouverte (mot de passe ou badge, 16/10) : memes reperes locaux, puis l'accueil. */
function connexionAcceptee(data) {
    if (Modernizr.localstorage) {
        localStorage.setItem("xtypeuser", data.xtypeuser);
        localStorage.setItem("OFFICINE", data.OFFICINE);
        localStorage.setItem("str_PIC", data.str_PIC);
        localStorage.setItem("lg_EMPLACEMENT_ID", data.lg_EMPLACEMENT_ID);

        window.location.replace("../general/");
    }
}

function authenticate(str_LOGIN, Str_PASSWORD) {
    messageConnexion('');
    /* rapport d'exploitation du 13/11, point 4 : serveur en prechauffage, la connexion part des qu'il est pret */
    if (window.prestigeDemarrage && window.prestigeDemarrage.retenir(str_LOGIN, Str_PASSWORD)) {
        return;
    }
    //  alert(str_LOGIN);
        $("#loader").show();
    jQuery.ajax(
            {
                type: "POST",
                url: "../api/v1/user/auth",
                dataType: 'json',
                contentType: 'application/json',
                data: JSON.stringify({"login": str_LOGIN, "password": Str_PASSWORD}),
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                /* plan du 09/11, point 7 : le nom du poste (garde sur ce poste) part avec la connexion, pour le
                   journal et la liste des postes connus ; sinon le serveur prend le nom reseau. beforeSend : jQuery
                   1.4 de cette page ignore l'option « headers ». */
                beforeSend: function (xhr) {
                    var nom = '';
                    try {
                        nom = window.localStorage.getItem('prestige.poste') || '';
                    } catch (e) {
                        nom = '';
                    }
                    if (nom) {
                        xhr.setRequestHeader('X-Poste', encodeURIComponent(nom));
                    }
                }, success: function (data) {
                    console.log(data.success);
                    if (data.success) {
                        connexionAcceptee(data);
                    } else if (data.changerMotDePasse) {
                        demanderNouveauMotDePasse(data.message, data.longueurMin);
                        $("#loader").hide();
                    }else{
                        messageConnexion(data.message || "Identifiant ou mot de passe incorrect.");
                        $("#loader").hide();
                    }

                }, error: function () {
                    messageConnexion("Le serveur ne répond pas. Vérifiez le réseau et réessayez.");
                    $("#loader").hide();
                }
            }
    );/*
     jQuery.post("../api/v1/user/auth", {"login": str_LOGIN, "password": Str_PASSWORD}, function (json, textStatus) {
     console.log(json);
     console.log(textStatus);
     var obj = jQuery.parseJSON(json);
     if (obj.success) {
     if (Modernizr.localstorage) {
     //                alert(obj[0].lg_EMPLACEMENT_ID);
     var xtypeuser = obj.xtypeuser;
     localStorage.setItem("xtypeuser", xtypeuser);
     localStorage.setItem("OFFICINE", obj.OFFICINE);
     localStorage.setItem("str_PIC", obj.str_PIC);
     localStorage.setItem("lg_EMPLACEMENT_ID", obj.lg_EMPLACEMENT_ID);
     
     window.location.replace("../general/");
     }
     
     //    window.location.replace("../general/");
     } else {
     alert(obj[0].desc_statut);
     
     }
     $("#loader").hide();
     });
     */
}

/*
 * Demande du 10/12 (compte dici) : mot de passe provisoire. Le serveur n'ouvre pas la session ; la page montre deux
 * champs (nouveau mot de passe, confirmation) a la place du bouton « Se connecter ». Aucune fenetre.
 */
/* retour du 15/12 : longueur minimale des mots de passe, parametre de l'officine envoye par le serveur (8 par defaut) */
var longueurMinMotDePasse = 8;

function demanderNouveauMotDePasse(message, longueurMin) {
    if (longueurMin > 0) {
        longueurMinMotDePasse = longueurMin;
        $('#pl-nouveau-mdp').attr('placeholder', 'Au moins ' + longueurMin + ' caractères');
    }
    var bloc = document.getElementById('pl-changement');
    if (!bloc) {
        messageConnexion(message);
        return;
    }
    bloc.hidden = false;
    $('#login').hide();
    $('#str_login').attr('readonly', 'readonly');
    $('#str_password').attr('readonly', 'readonly');
    messageConnexion(message);
    if (!bloc.getAttribute('data-pret')) {
        bloc.setAttribute('data-pret', '1');
        $('#pl-changer-mdp').click(changerMotDePasseProvisoire);
        $('#pl-confirmer-mdp').keypress(function (e) {
            if (e.which == 13) {
                changerMotDePasseProvisoire();
            }
        });
    }
    setTimeout(function () {
        $('#pl-nouveau-mdp').focus();
    }, 0);
}

function changerMotDePasseProvisoire() {
    var nouveau = $('#pl-nouveau-mdp').val(), confirmation = $('#pl-confirmer-mdp').val();
    if (!nouveau || nouveau.length < longueurMinMotDePasse) {
        messageConnexion('Le nouveau mot de passe doit compter au moins ' + longueurMinMotDePasse + ' caractères.');
        return;
    }
    if (nouveau !== confirmation) {
        messageConnexion('La confirmation ne correspond pas au nouveau mot de passe.');
        return;
    }
    messageConnexion('');
    $("#loader").show();
    jQuery.ajax({
        type: "POST",
        url: "../api/v1/user/auth-changer-mot-de-passe",
        dataType: 'json',
        contentType: 'application/json',
        data: JSON.stringify({"login": $('#str_login').val(), "password": $('#str_password').val(), "nouveau": nouveau}),
        success: function (data) {
            if (data.success) {
                connexionAcceptee(data);
            } else {
                messageConnexion(data.message || "Identifiant ou mot de passe incorrect.");
                $("#loader").hide();
            }
        }, error: function () {
            messageConnexion("Le serveur ne répond pas. Vérifiez le réseau et réessayez.");
            $("#loader").hide();
        }
    });
}
